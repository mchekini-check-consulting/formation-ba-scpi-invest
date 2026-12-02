import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { captureLogs } from '../logging/capture.js';
import { routesVirements } from '../virements/routes.js';
import { creerServiceVirements } from '../virements/service.js';
import { depotMemoire } from '../virements/depot-memoire.js';
import { depotMouvementsMemoire } from './depot-memoire.js';
import { routesMouvements } from './routes.js';
import { creerServiceMouvements } from './service.js';

const DEV = 'gateway.formation-ba-scpi-invest.dev.check-consulting.net';
const QUALIF = 'gateway.formation-ba-scpi-invest.qualif.check-consulting.net';
const MOUVEMENT = JSON.stringify({
  idMessage: 'mv-1',
  sens: 'DEBIT',
  nature: 'PRELEVEMENT',
  statut: 'REJETE',
  emetteur: 'Transitions Europe',
  montant: 200,
  date: '2026-12-05',
  libelle: 'Versement programmé V-2002',
  motif: 'Provision insuffisante',
});

async function application() {
  const mouvements = creerServiceMouvements(depotMouvementsMemoire(), captureLogs().log);
  await mouvements.recevoir(MOUVEMENT);
  const virements = creerServiceVirements(vi.fn(), 'banque.virement.v1', depotMemoire());
  return createApp(vi.fn(), captureLogs().log, [
    routesVirements(virements, async () => ({ mouvements: await mouvements.vider() })),
    routesMouvements(mouvements),
  ]);
}

describe('GET /mouvements (US-18, dev)', () => {
  it('mouvements reçus, plus récent d’abord', async () => {
    const res = await request(await application())
      .get('/mouvements')
      .set('Host', DEV)
      .expect(200);
    expect(res.body.mouvements).toEqual([
      expect.objectContaining({
        idMessage: 'mv-1',
        statut: 'REJETE',
        motif: 'Provision insuffisante',
        recuLe: expect.any(String),
      }),
    ]);
  });

  it.each([[QUALIF], ['banque-investisseur']])('fermé ailleurs (%s) : 404', async (host) => {
    await request(await application())
      .get('/mouvements')
      .set('Host', host)
      .expect(404, { message: 'introuvable' });
  });

  it('POST /remise-a-zero : virements et mouvements effacés', async () => {
    const app = await application();
    const res = await request(app).post('/remise-a-zero').set('Host', DEV).expect(200);
    expect(res.body).toEqual({ virements: 0, mouvements: 1 });
    const liste = await request(app).get('/mouvements').set('Host', DEV).expect(200);
    expect(liste.body.mouvements).toEqual([]);
  });
});
