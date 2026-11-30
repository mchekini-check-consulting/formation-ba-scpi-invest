import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { captureLogs } from '../logging/capture.js';
import { routesVirements } from './routes.js';
import { creerServiceVirements } from './service.js';
import { depotMemoire } from './depot-memoire.js';

const DEV = 'gateway.formation-ba-scpi-invest.dev.check-consulting.net';
const QUALIF = 'gateway.formation-ba-scpi-invest.qualif.check-consulting.net';
const SAISIE = {
  ibanBeneficiaire: 'FR7630006000011234567890189',
  bicBeneficiaire: 'AGRIFRPPXXX',
  montant: 3000,
  libelle: 'SIP-COME-20261113-4HX8QA',
};

function application(publier = vi.fn().mockResolvedValue(undefined)) {
  const service = creerServiceVirements(publier, 'banque.virement.v1', depotMemoire());
  return createApp(vi.fn(), captureLogs().log, [routesVirements(service)]);
}

describe('POST /virements (dev)', () => {
  it('virement émis : 201, puis visible dans GET /virements', async () => {
    const app = application();
    const res = await request(app).post('/virements').set('Host', DEV).send(SAISIE).expect(201);
    expect(res.body.virement).toMatchObject({ ...SAISIE, idMessage: expect.any(String) });
    const liste = await request(app).get('/virements').set('Host', DEV).expect(200);
    expect(liste.body.virements).toEqual([{ ...res.body.virement, emisLe: expect.any(String) }]);
  });

  it('saisie invalide : 400 avec le message à afficher', async () => {
    const res = await request(application())
      .post('/virements')
      .set('Host', 'localhost:8082')
      .send({ ...SAISIE, montant: -1 })
      .expect(400);
    expect(res.body.message).toContain('Montant invalide');
  });

  it('sans corps : 400', async () => {
    await request(application()).post('/virements').set('Host', DEV).expect(400);
  });

  it('erreur inattendue : 500', async () => {
    const publier = vi.fn().mockRejectedValue(new Error('Kafka indisponible'));
    await request(application(publier))
      .post('/virements')
      .set('Host', DEV)
      .send(SAISIE)
      .expect(500);
  });

  it('POST /remise-a-zero : virements effacés, nombre renvoyé', async () => {
    const app = application();
    await request(app).post('/virements').set('Host', DEV).send(SAISIE).expect(201);
    const res = await request(app).post('/remise-a-zero').set('Host', DEV).expect(200);
    expect(res.body).toEqual({ virements: 1 });
    const liste = await request(app).get('/virements').set('Host', DEV).expect(200);
    expect(liste.body.virements).toEqual([]);
    await request(app).post('/remise-a-zero').set('Host', QUALIF).expect(404);
  });

  it.each([[QUALIF], ['banque-investisseur']])('fermé ailleurs (%s) : 404', async (host) => {
    await request(application()).post('/virements').set('Host', host).send(SAISIE).expect(404);
    await request(application())
      .get('/virements')
      .set('Host', host)
      .expect(404, { message: 'introuvable' });
  });
});
