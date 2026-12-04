import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { captureLogs } from '../logging/capture.js';
import { creerEnvoiAccuses } from './accuses.js';
import { creerBoite } from './boite.js';
import {
  depotAccusesMemoire,
  depotDecisionsMemoire,
  depotPrelevementsMemoire,
  depotRevenusMemoire,
} from '../db/depot-memoire.js';
import { creerEnvoiDecisions, MOTIF_OBLIGATOIRE, SANS_ACCUSE } from './decisions.js';
import { creerEnvoiPrelevements } from './prelevements.js';
import { creerVersementRevenus } from './revenus.js';
import { routesBoite } from './routes.js';
import type { VirementRecu } from './virements.js';

const DEV = 'gateway.formation-ba-scpi-invest.dev.check-consulting.net';
const QUALIF = 'gateway.formation-ba-scpi-invest.qualif.check-consulting.net';
const ETAT = {
  active: true,
  connecte: true,
  topic: 'scpi.souscription.dossier.v1',
  groupe: 'societe-gestion',
  erreur: null,
};

function application() {
  const boite = creerBoite();
  boite.ajouter({
    partition: 0,
    offset: 0,
    cle: 'BS-2026-000001',
    valeur: '{"idMessage":"a","idDossier":"BS-2026-000001"}',
  });
  // US-18 : un mandat reçu (V-2002, 1 part à 200 € tous les 3 mois à partir du 05/12/2026)
  const mandats = creerBoite();
  mandats.ajouter({ partition: 0, offset: 0, cle: 'V-2002', valeur: MANDAT });
  const prelevements = creerEnvoiPrelevements(
    publier,
    { prelevement: 'scpi.versement-programme.prelevement.v1', mouvement: 'banque.mouvement.v1' },
    depotPrelevementsMemoire(),
    (idVersement) => mandats.mandat(idVersement),
  );
  const revenus = creerVersementRevenus(
    publier,
    { distribution: 'scpi.revenus.distribution.v1', mouvement: 'banque.mouvement.v1' },
    depotRevenusMemoire(),
    async () => [
      {
        referencePaiement: 'PRL-TREU-20261205-4HX8QA',
        origine: 'V-2002',
        codeScpi: 'TREU',
        nomScpi: 'Transitions Europe',
        type: 'PLEINE_PROPRIETE',
        nombreParts: 1,
        dateJouissance: '2026-10-01',
        dureeDemembrement: null,
      },
    ],
  );
  return createApp(vi.fn(), captureLogs().log, [
    routesBoite(
      boite,
      { etat: () => ETAT },
      envoi,
      decisions,
      { liste: async () => [VIREMENT] },
      { remettreAZero: async () => REMISE },
      { mandats, prelevements, revenus },
    ),
  ]);
}

const MANDAT = JSON.stringify({
  idMessage: 'm-1',
  idVersement: 'V-2002',
  codeSCPI: 'TREU',
  delaiJouissance: 5,
  nombreParts: 1,
  prixPart: 200,
  montant: 200,
  intervalleMois: 3,
  datePremierPrelevement: '2026-12-05',
  iban: 'FR7630006000011234567890189',
});

const VIREMENT: VirementRecu = {
  idMessage: 'v-1',
  iban: 'FR7630006000011234567890189',
  bic: 'AGRIFRPPXXX',
  montant: 3000,
  libelle: 'SIP-COME-20261113-4HX8QA',
  dateVirement: '2026-11-24',
  statut: 'rapproche',
  motifAnomalie: null,
  idDossier: 'BS-2026-000001',
  referenceVirement: 'SIP-COME-20261113-4HX8QA',
  dateJouissance: '2027-05-01',
  recuLe: '2026-11-24T10:00:00.000Z',
};

const REMISE = {
  accuses: 2,
  decisions: 2,
  virements: 1,
  prelevements: 4,
  revenus: 5,
  messagesBoite: 3,
  mandats: 1,
  kafka: { active: true as const, messagesEffaces: { 'scpi.souscription.dossier.v1': 3 } },
};

describe('POST /remise-a-zero (dev)', () => {
  it('données de test effacées : nombres par source', async () => {
    const res = await request(application()).post('/remise-a-zero').set('Host', DEV).expect(200);
    expect(res.body).toEqual(REMISE);
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    const res = await request(application()).post('/remise-a-zero').set('Host', QUALIF);
    expect(res.status).toBe(404);
  });
});

const publier = vi.fn().mockResolvedValue(undefined);
const accusesEnvoyes = depotAccusesMemoire();
const envoi = creerEnvoiAccuses(publier, 'scpi.souscription.accuse-reception.v1', accusesEnvoyes);
const decisions = creerEnvoiDecisions(
  publier,
  'scpi.souscription.decision.v1',
  depotDecisionsMemoire(),
  () => null,
  accusesEnvoyes,
);
// AN-46 : la décision suppose l'accusé de réception du dossier déjà envoyé
const accuser = (idDossier: string) =>
  request(application())
    .post('/accuses')
    .set('Host', DEV)
    .send({ idDossier, variante: 'normal' })
    .expect(201);

describe('POST /decisions (US-14, dev)', () => {
  it('AN-46 : refus sans accusé de réception : 409 avec le message, rien publié', async () => {
    publier.mockClear();
    const res = await request(application())
      .post('/decisions')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000004', variante: 'refusee', libelleMotif: 'KYC incomplet' })
      .expect(409);
    expect(res.body.message).toBe(SANS_ACCUSE);
    expect(publier).not.toHaveBeenCalled();
  });

  it('AN-46 : refus sans motif : 400 avec le message', async () => {
    await accuser('BS-2026-000005');
    const res = await request(application())
      .post('/decisions')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000005', variante: 'refusee', libelleMotif: '  ' })
      .expect(400);
    expect(res.body.message).toBe(MOTIF_OBLIGATOIRE);
  });

  it('refus avec motif après l’accusé : 201 avec le message publié', async () => {
    await accuser('BS-2026-000001');
    const res = await request(application())
      .post('/decisions')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000001', variante: 'refusee', libelleMotif: 'KYC incomplet' })
      .expect(201);
    expect(res.body.message).toMatchObject({
      idDossier: 'BS-2026-000001',
      decision: 'REFUSEE',
      libelleMotif: 'KYC incomplet',
    });
    expect(publier).toHaveBeenCalledWith(
      'scpi.souscription.decision.v1',
      'BS-2026-000001',
      res.body.message,
    );
    // La boîte affiche ensuite la décision envoyée pour ce dossier
    const boite = await request(application()).get('/messages').set('Host', DEV).expect(200);
    expect(boite.body.decisions['BS-2026-000001']).toContainEqual({
      idMessage: res.body.message.idMessage,
      decision: 'REFUSEE',
      libelleMotif: 'KYC incomplet',
      referenceVirement: null,
      envoyeeLe: expect.any(String),
    });
  });

  it('acceptation d’un dossier absent de la boîte : 409 avec le message', async () => {
    await accuser('BS-2026-000003');
    const res = await request(application())
      .post('/decisions')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000003', variante: 'acceptee' })
      .expect(409);
    expect(res.body.message).toContain('référence de virement');
  });

  it('doublon sans décision envoyée : 409 avec le message', async () => {
    const res = await request(application())
      .post('/decisions')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000002', variante: 'doublon' })
      .expect(409);
    expect(res.body.message).toContain('Aucune décision');
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    const res = await request(application())
      .post('/decisions')
      .set('Host', QUALIF)
      .send({ idDossier: 'BS-2026-000001', variante: 'acceptee' });
    expect(res.status).toBe(404);
  });
});

describe('POST /accuses (US-13, dev)', () => {
  it('AN-46 : accusé envoyé, affiché par GET /messages', async () => {
    const res = await accuser('BS-2026-000006');
    const boite = await request(application()).get('/messages').set('Host', DEV).expect(200);
    expect(boite.body.accuses['BS-2026-000006']).toEqual({
      idMessage: res.body.message.idMessage,
      dateReception: res.body.message.dateReception,
      envoyeLe: expect.any(String),
    });
  });

  it('envoie l’accusé : 201 avec le message publié', async () => {
    const res = await request(application())
      .post('/accuses')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000001', variante: 'normal' })
      .expect(201);
    expect(res.body.message).toMatchObject({
      idDossier: 'BS-2026-000001',
      idMessage: expect.any(String),
    });
    expect(publier).toHaveBeenCalledWith(
      'scpi.souscription.accuse-reception.v1',
      'BS-2026-000001',
      res.body.message,
    );
  });

  it('demande invalide : 400 avec le message', async () => {
    const res = await request(application())
      .post('/accuses')
      .set('Host', DEV)
      .send({ variante: 'normal' })
      .expect(400);
    expect(res.body.message).toContain('idDossier');
  });

  it('erreur inattendue : 500', async () => {
    publier.mockRejectedValueOnce(new Error('Kafka indisponible'));
    const res = await request(application())
      .post('/accuses')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000001', variante: 'normal' });
    expect(res.status).toBe(500);
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    const res = await request(application())
      .post('/accuses')
      .set('Host', QUALIF)
      .send({ idDossier: 'BS-2026-000001', variante: 'normal' });
    expect(res.status).toBe(404);
  });
});

describe('GET /messages (boîte de réception, dev)', () => {
  it.each([[DEV], ['localhost:8081'], ['127.0.0.1']])(
    'ouvert (%s) : état, compteurs, messages et virements reçus',
    async (host) => {
      const res = await request(application()).get('/messages').set('Host', host).expect(200);
      expect(res.body).toMatchObject({
        kafka: ETAT,
        compteurs: { lus: 1, doublons: 0, invalides: 0 },
        messages: [{ cle: 'BS-2026-000001', message: { idDossier: 'BS-2026-000001' } }],
        accuses: expect.any(Object),
        virements: [VIREMENT],
        mandats: [expect.objectContaining({ idVersement: 'V-2002', codeScpi: 'TREU' })],
        prelevements: { 'V-2002': { prochaineEcheance: '2026-12-05', envoyes: [] } },
        revenus: {
          scpis: [{ code: 'TREU', nom: 'Transitions Europe', placements: ['V-2002'] }],
          envoyes: [],
        },
      });
    },
  );

  it.each([[QUALIF], ['societe-gestion']])('fermé ailleurs (%s) : 404', async (host) => {
    await request(application())
      .get('/messages')
      .set('Host', host)
      .expect(404, { message: 'introuvable' });
  });
});

describe('POST /prelevements (US-18, dev)', () => {
  it('prélèvement effectué : 201 avec le message publié', async () => {
    const res = await request(application())
      .post('/prelevements')
      .set('Host', DEV)
      .send({ idVersement: 'V-2002', variante: 'effectue' })
      .expect(201);
    expect(res.body.message).toMatchObject({
      idVersement: 'V-2002',
      resultat: 'EFFECTUE',
      datePrelevement: '2026-12-05',
      montant: 200,
      dateJouissance: '2027-06-01', // 01/01/2027 + délai de 5 mois
    });
  });

  it('versement sans mandat reçu : 409 avec le message', async () => {
    const res = await request(application())
      .post('/prelevements')
      .set('Host', DEV)
      .send({ idVersement: 'V-9999', variante: 'rejete' })
      .expect(409);
    expect(res.body.message).toBe('Mandat absent de la boîte de la SCPI : rien à prélever.');
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    const res = await request(application())
      .post('/prelevements')
      .set('Host', QUALIF)
      .send({ idVersement: 'V-2002', variante: 'effectue' });
    expect(res.status).toBe(404);
  });
});

describe('POST /revenus (US-18, dev)', () => {
  const demande = {
    codeScpi: 'TREU',
    periodeDebut: '2026-10',
    periodeFin: '2026-12',
    montantParPart: 2.5,
  };

  it('aperçu : 201 avec les lignes calculées', async () => {
    const res = await request(application())
      .post('/revenus')
      .set('Host', DEV)
      .send({ ...demande, variante: 'apercu' })
      .expect(201);
    expect(res.body.message).toEqual({
      lignes: [expect.objectContaining({ origine: 'V-2002', montant: 2.5, statut: 'a_verser' })],
      envoyes: [],
    });
  });

  it('demande invalide : 400 avec le message', async () => {
    const res = await request(application())
      .post('/revenus')
      .set('Host', DEV)
      .send({ ...demande, montantParPart: -1, variante: 'verser' })
      .expect(400);
    expect(res.body.message).toBe('montantParPart : nombre entre 0 et 1000 €.');
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    const res = await request(application())
      .post('/revenus')
      .set('Host', QUALIF)
      .send({ ...demande, variante: 'apercu' });
    expect(res.status).toBe(404);
  });
});
