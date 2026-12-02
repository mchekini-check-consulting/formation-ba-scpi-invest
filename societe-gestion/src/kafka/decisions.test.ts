import { describe, expect, it, vi } from 'vitest';
import { depotDecisionsMemoire } from '../db/depot-memoire.js';
import { ErreurEnvoi, KAFKA_DESACTIVE } from './accuses.js';
import type { DossierRecu } from './boite.js';
import {
  ALPHABET_REFERENCE,
  BIC_DEMO,
  CODE_MOTIF_DEMO,
  creerEnvoiDecisions,
  IBAN_DEMO,
  referenceVirement,
} from './decisions.js';

const TOPIC = 'scpi.souscription.decision.v1';
const DOSSIER = 'BS-2026-001015';
const ENVOYEE_LE = new Date('2026-11-30T14:00:00Z');
// Dossier reçu dans la boîte : 12 parts « Comète » (code COME), 3 000 €, jouissance 5 mois
const COMETE: DossierRecu = { codeScpi: 'COME', montant: 3000, delaiJouissance: 5 };
const REFERENCE = 'SIP-COME-20261130-4HX8QA';
// Tirages qui donnent 4HX8QA, puis recommencent
const tirageFixe = () => {
  let i = 0;
  return () => [2, 15, 29, 6, 22, 8][i++ % 6];
};

function preparer() {
  const publier = vi.fn().mockResolvedValue(undefined);
  const depot = depotDecisionsMemoire(() => ENVOYEE_LE);
  let n = 0;
  const envoi = creerEnvoiDecisions(
    publier,
    TOPIC,
    depot,
    (idDossier) => (idDossier === DOSSIER ? COMETE : null),
    () => `id-${++n}`,
    () => ENVOYEE_LE,
    tirageFixe(),
  );
  return { publier, envoi, depot };
}

describe('référence de virement fixée par la SCPI (US-15)', () => {
  // 13/11/2026 à 23 h 30 à Paris (22 h 30 UTC) : la date d'acceptation est celle de Paris
  const ACCEPTEE_LE = new Date('2026-11-13T22:30:00Z');

  it('SIP-<code>-<date de Paris AAAAMMJJ>-<6 caractères tirés>', () => {
    expect(referenceVirement('COME', ACCEPTEE_LE, tirageFixe())).toBe('SIP-COME-20261113-4HX8QA');
  });

  it('6 caractères sans 0, 1, I ni O', () => {
    expect(ALPHABET_REFERENCE).toHaveLength(32);
    expect(ALPHABET_REFERENCE).not.toMatch(/[01IO]/);
    for (let n = 0; n < 50; n++) {
      expect(referenceVirement('irze', ACCEPTEE_LE)).toMatch(
        /^SIP-IRZE-20261113-[2-9A-HJ-NP-Z]{6}$/,
      );
    }
  });

  it('acceptation : la SCPI garde la référence, le montant et le délai du dossier', async () => {
    const { envoi, depot } = preparer();
    await envoi.envoyer(DOSSIER, 'acceptee');
    expect(await depot.attendu(REFERENCE)).toEqual({ idDossier: DOSSIER, ...COMETE });
    expect(await depot.attendu('SIP-COME-20261130-ZZZZZZ')).toBeNull();
  });

  it('référence déjà prise : une autre est tirée', async () => {
    const publier = vi.fn().mockResolvedValue(undefined);
    const depot = depotDecisionsMemoire();
    await depot.enregistrer({
      idMessage: 'x',
      idDossier: 'BS-2026-000009',
      referenceVirement: REFERENCE,
    });
    const tirages = [2, 15, 29, 6, 22, 8, 31, 31, 31, 31, 31, 31];
    const envoi = creerEnvoiDecisions(
      publier,
      TOPIC,
      depot,
      () => COMETE,
      () => 'id-1',
      () => ENVOYEE_LE,
      () => tirages.shift() ?? 0,
    );
    expect(await envoi.envoyer(DOSSIER, 'acceptee')).toMatchObject({
      referenceVirement: 'SIP-COME-20261130-ZZZZZZ',
    });
  });

  it('aucune référence libre après 5 tirages : erreur, rien publié', async () => {
    const publier = vi.fn().mockResolvedValue(undefined);
    const depot = depotDecisionsMemoire();
    await depot.enregistrer({
      idMessage: 'x',
      idDossier: 'BS-2026-000009',
      referenceVirement: REFERENCE,
    });
    const envoi = creerEnvoiDecisions(
      publier,
      TOPIC,
      depot,
      () => COMETE,
      () => 'id-1',
      () => ENVOYEE_LE,
      tirageFixe(),
    );
    await expect(envoi.envoyer(DOSSIER, 'acceptee')).rejects.toThrow('aucune référence libre');
    expect(publier).not.toHaveBeenCalled();
  });

  it('dossier absent de la boîte : 409, rien publié', async () => {
    const { publier, envoi } = preparer();
    await expect(envoi.envoyer('BS-2026-000404', 'acceptee')).rejects.toMatchObject({
      status: 409,
    });
    expect(publier).not.toHaveBeenCalled();
  });
});

describe('décisions déjà envoyées (écran de test)', () => {
  it('par dossier, la plus récente d’abord ; doublons et invalides non retenus', async () => {
    const { envoi } = preparer();
    expect(await envoi.historique()).toEqual({});
    await envoi.envoyer(DOSSIER, 'acceptee');
    await envoi.envoyer(DOSSIER, 'doublon');
    await envoi.envoyer(DOSSIER, 'invalide');
    await envoi.envoyer(DOSSIER, 'refusee', 'Dossier KYC incomplet');
    await envoi.envoyer('BS-2026-001002', 'refusee');
    expect(await envoi.historique()).toEqual({
      [DOSSIER]: [
        {
          idMessage: 'id-3',
          decision: 'REFUSEE',
          libelleMotif: 'Dossier KYC incomplet',
          referenceVirement: null,
          envoyeeLe: ENVOYEE_LE.toISOString(),
        },
        {
          idMessage: 'id-1',
          decision: 'ACCEPTEE',
          libelleMotif: null,
          referenceVirement: REFERENCE,
          envoyeeLe: ENVOYEE_LE.toISOString(),
        },
      ],
      'BS-2026-001002': [
        {
          idMessage: 'id-4',
          decision: 'REFUSEE',
          libelleMotif: null,
          referenceVirement: null,
          envoyeeLe: ENVOYEE_LE.toISOString(),
        },
      ],
    });
  });

  it('publication en échec : décision non retenue', async () => {
    const { publier, envoi } = preparer();
    publier.mockRejectedValueOnce(new Error('Kafka indisponible'));
    await expect(envoi.envoyer(DOSSIER, 'acceptee')).rejects.toThrow('Kafka indisponible');
    expect(await envoi.historique()).toEqual({});
  });
});

describe('envoi des décisions par la SCPI simulée (US-14)', () => {
  it('acceptée : message C3 avec IBAN, BIC et référence, clé = idDossier', async () => {
    const { publier, envoi } = preparer();
    const message = await envoi.envoyer(DOSSIER, 'acceptee');
    expect(message).toEqual({
      idMessage: 'id-1',
      idDossier: DOSSIER,
      decision: 'ACCEPTEE',
      iban: IBAN_DEMO,
      bic: BIC_DEMO,
      referenceVirement: REFERENCE,
    });
    expect(publier).toHaveBeenCalledWith(TOPIC, DOSSIER, message);
  });

  it('refusée avec motif : code et libellé (espaces retirés)', async () => {
    const { envoi } = preparer();
    expect(await envoi.envoyer(DOSSIER, 'refusee', '  Dossier KYC incomplet ')).toEqual({
      idMessage: 'id-1',
      idDossier: DOSSIER,
      decision: 'REFUSEE',
      codeMotif: CODE_MOTIF_DEMO,
      libelleMotif: 'Dossier KYC incomplet',
    });
  });

  it.each([[undefined], [''], ['   '], [42]])(
    'refusée sans motif (%j) : ni code ni libellé',
    async (motif) => {
      const { envoi } = preparer();
      expect(await envoi.envoyer(DOSSIER, 'refusee', motif)).toEqual({
        idMessage: 'id-1',
        idDossier: DOSSIER,
        decision: 'REFUSEE',
      });
    },
  );

  it('doublon : renvoie à l’identique la dernière décision du dossier', async () => {
    const { publier, envoi } = preparer();
    await envoi.envoyer(DOSSIER, 'acceptee');
    const refus = await envoi.envoyer(DOSSIER, 'refusee');
    expect(await envoi.envoyer(DOSSIER, 'doublon')).toEqual(refus);
    expect(publier).toHaveBeenLastCalledWith(TOPIC, DOSSIER, refus);
  });

  it('doublon sans décision déjà envoyée : 409, rien publié', async () => {
    const { publier, envoi } = preparer();
    await expect(envoi.envoyer(DOSSIER, 'doublon')).rejects.toMatchObject({ status: 409 });
    expect(publier).not.toHaveBeenCalled();
  });

  it('invalide : sans decision, et pas retenue pour le doublon', async () => {
    const { envoi } = preparer();
    expect(await envoi.envoyer(DOSSIER, 'invalide')).toEqual({
      idMessage: 'id-1',
      idDossier: DOSSIER,
    });
    await expect(envoi.envoyer(DOSSIER, 'doublon')).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    [undefined, 'acceptee', ''],
    ['1015', 'acceptee', ''],
    [DOSSIER, 'autre', ''],
    [DOSSIER, 'refusee', 'x'.repeat(201)],
  ])('demande invalide (%s, %s) : 400', async (idDossier, variante, motif) => {
    const { publier, envoi } = preparer();
    await expect(envoi.envoyer(idDossier, variante, motif)).rejects.toMatchObject({ status: 400 });
    expect(publier).not.toHaveBeenCalled();
  });

  it('sans Kafka : 503', async () => {
    const envoi = creerEnvoiDecisions(null, TOPIC, depotDecisionsMemoire(), () => COMETE);
    const erreur = await envoi.envoyer(DOSSIER, 'acceptee').catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(ErreurEnvoi);
    expect(erreur).toMatchObject({ status: 503, message: KAFKA_DESACTIVE });
  });
});

describe('jouissance imposée à l’acceptation (US-18, outil de test)', () => {
  it('date gardée avec le dossier accepté ; ignorée pour un refus ; invalide : 400', async () => {
    const { envoi, depot } = preparer();
    await envoi.envoyer(DOSSIER, 'acceptee', '', '2026-02-01');
    expect(await depot.attendu(REFERENCE)).toEqual({
      idDossier: DOSSIER,
      ...COMETE,
      jouissanceImposee: '2026-02-01',
    });
    await expect(envoi.envoyer(DOSSIER, 'refusee', '', 'pas une date')).resolves.toMatchObject({
      decision: 'REFUSEE',
    });
    await expect(envoi.envoyer(DOSSIER, 'acceptee', '', '2026-13-01')).rejects.toMatchObject({
      status: 400,
    });
  });
});
