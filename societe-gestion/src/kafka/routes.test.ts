import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { captureLogs } from '../logging/capture.js';
import { creerEnvoiAccuses } from './accuses.js';
import { creerBoite } from './boite.js';
import { depotDecisionsMemoire } from '../db/depot-memoire.js';
import { creerEnvoiDecisions } from './decisions.js';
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
  return createApp(vi.fn(), captureLogs().log, [
    routesBoite(
      boite,
      { etat: () => ETAT },
      envoi,
      decisions,
      { liste: async () => [VIREMENT] },
      { remettreAZero: async () => REMISE },
    ),
  ]);
}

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
  decisions: 2,
  virements: 1,
  messagesBoite: 3,
  kafka: { active: true as const, messagesEffaces: { 'scpi.souscription.dossier.v1': 3 } },
};

describe('POST /remise-a-zero (dev)', () => {
  it('données de test effacées : nombres par source', async () => {
    const res = await request(application()).post('/remise-a-zero').set('Host', DEV).expect(200);
    expect(res.body).toEqual(REMISE);
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    await request(application()).post('/remise-a-zero').set('Host', QUALIF).expect(404);
  });
});

const publier = vi.fn().mockResolvedValue(undefined);
const envoi = creerEnvoiAccuses(publier, 'scpi.souscription.accuse-reception.v1');
const decisions = creerEnvoiDecisions(
  publier,
  'scpi.souscription.decision.v1',
  depotDecisionsMemoire(),
  () => null,
);

describe('POST /decisions (US-14, dev)', () => {
  it('refus avec motif : 201 avec le message publié', async () => {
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
    await request(application())
      .post('/decisions')
      .set('Host', QUALIF)
      .send({ idDossier: 'BS-2026-000001', variante: 'acceptee' })
      .expect(404);
  });
});

describe('POST /accuses (US-13, dev)', () => {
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
    await request(application())
      .post('/accuses')
      .set('Host', DEV)
      .send({ idDossier: 'BS-2026-000001', variante: 'normal' })
      .expect(500);
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    await request(application())
      .post('/accuses')
      .set('Host', QUALIF)
      .send({ idDossier: 'BS-2026-000001', variante: 'normal' })
      .expect(404);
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
        virements: [VIREMENT],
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
