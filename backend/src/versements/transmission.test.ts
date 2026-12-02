import { describe, expect, it, vi } from 'vitest';
import type { CanalKafka } from '../kafka/producteur.js';
import { captureLogs } from '../logging/capture.js';
import { dossierExemple } from '../transmission/exemple.js';
import { construireMessageMandat, type VersementATransmettre } from './message.js';
import {
  creerTransmissionVersementsService,
  MAX_PAR_PASSAGE,
  type DepotTransmissionVersements,
} from './transmission.js';

const TOPIC = 'scpi.versement-programme.mandat.v1';
const IBAN = 'FR7630006000011234567890189';

function versement(surcharge: Partial<VersementATransmettre> = {}): VersementATransmettre {
  return {
    id: 2002,
    idMessage: '6f1c2b1e-0000-4000-8000-000000002002',
    codeScpi: 'TREU',
    scpiNom: 'Transitions Europe',
    delaiJouissance: 5,
    parcours: 'premiere_souscription',
    dossierInitial: { id: 1050, demandeLe: new Date('2026-11-26T10:00:00Z') },
    nombreParts: 1,
    prixPart: 200,
    montant: 200,
    intervalleMois: 1,
    premierPrelevementLe: '2026-12-05',
    iban: IBAN,
    mandatAccepteLe: new Date('2026-11-26T10:00:00Z'),
    email: 'investisseur@exemple.test',
    reponsesKyc: dossierExemple().reponsesKyc,
    ...surcharge,
  };
}

describe('message du mandat (US-17, règle 13)', () => {
  it('format proposé, sur le modèle du message dossier', () => {
    expect(construireMessageMandat(versement())).toEqual({
      idMessage: '6f1c2b1e-0000-4000-8000-000000002002',
      idVersement: 'V-2002',
      codeSCPI: 'TREU',
      nomSCPI: 'Transitions Europe',
      delaiJouissance: 5,
      parcours: 'PREMIERE_SOUSCRIPTION',
      idDossierInitial: 'BS-2026-001050',
      nombreParts: 1,
      prixPart: 200,
      montant: 200,
      typeInvestissement: 'PLEINE_PROPRIETE',
      modeInvestissement: 'VERSEMENT_PROGRAMME',
      intervalleMois: 1,
      datePremierPrelevement: '2026-12-05',
      iban: IBAN,
      dateMandat: '2026-11-26T10:00:00.000Z',
      investisseur: {
        email: 'investisseur@exemple.test',
        identite: expect.objectContaining({ nom: 'Martin', prenom: 'Claire', nomNaissance: null }),
        coordonnees: expect.objectContaining({ ville: 'Paris' }),
      },
    });
  });

  it('déjà porteur : pas de dossier initial', () => {
    expect(
      construireMessageMandat(versement({ parcours: 'deja_porteur', dossierInitial: null })),
    ).toMatchObject({ parcours: 'DEJA_PORTEUR', idDossierInitial: null });
  });
});

function fauxDepot(versements: VersementATransmettre[], sansCode = 0) {
  const transmis = new Set<number>();
  const depot: DepotTransmissionVersements = {
    async transmettreProchain(publier) {
      const prochain = versements.find((v) => !transmis.has(v.id));
      if (!prochain) return false;
      await publier(prochain);
      transmis.add(prochain.id);
      return true;
    },
    enAttenteSansCode: async () => sansCode,
  };
  return { depot, transmis };
}

const fauxCanal = (publier = vi.fn().mockResolvedValue({ topic: TOPIC })) => ({
  canal: { active: true, publier, fermer: vi.fn() } as unknown as CanalKafka,
  publier,
});

describe('transmission des mandats (US-17, règle 13)', () => {
  it('publie chaque mandat une seule fois, clé = V-<id> ; IBAN absent des logs', async () => {
    const { depot } = fauxDepot([versement(), versement({ id: 2003 })]);
    const { canal, publier } = fauxCanal();
    const { log, lignes } = captureLogs();
    const service = creerTransmissionVersementsService(depot, canal, TOPIC, log);

    expect(await service.transmettre()).toEqual({
      transmis: 2,
      enAttenteSansCode: 0,
      erreur: null,
    });
    expect(publier).toHaveBeenNthCalledWith(
      1,
      TOPIC,
      'V-2002',
      expect.objectContaining({ idVersement: 'V-2002' }),
    );
    expect(await service.transmettre()).toMatchObject({ transmis: 0 });
    expect(publier).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(lignes)).not.toContain(IBAN);
  });

  it('Kafka indisponible : rien n’est marqué transmis, reprise au passage suivant', async () => {
    const { depot, transmis } = fauxDepot([versement()]);
    const publier = vi
      .fn()
      .mockRejectedValueOnce(new Error('Kafka injoignable'))
      .mockResolvedValue({ topic: TOPIC });
    const { canal } = fauxCanal(publier);
    const { log, lignes } = captureLogs();
    const service = creerTransmissionVersementsService(depot, canal, TOPIC, log);

    expect(await service.transmettre()).toMatchObject({ transmis: 0, erreur: 'Error' });
    expect(transmis.size).toBe(0);
    expect(lignes.some((l) => l.level === 'WARN')).toBe(true);
    expect(await service.transmettre()).toMatchObject({ transmis: 1, erreur: null });
  });

  it('mandats en attente d’un code SCPI : signalés', async () => {
    const { depot } = fauxDepot([], 2);
    const { log, lignes } = captureLogs();
    const service = creerTransmissionVersementsService(depot, fauxCanal().canal, TOPIC, log);
    expect(await service.transmettre()).toEqual({
      transmis: 0,
      enAttenteSansCode: 2,
      erreur: null,
    });
    expect(lignes.some((l) => String(l.msg).includes('en attente'))).toBe(true);
  });

  it('au plus MAX_PAR_PASSAGE mandats par passage', async () => {
    const nombreux = Array.from({ length: MAX_PAR_PASSAGE + 1 }, (_, i) =>
      versement({ id: i + 1 }),
    );
    const { depot } = fauxDepot(nombreux);
    const service = creerTransmissionVersementsService(
      depot,
      fauxCanal().canal,
      TOPIC,
      captureLogs().log,
    );
    expect(await service.transmettre()).toMatchObject({ transmis: MAX_PAR_PASSAGE });
  });
});
