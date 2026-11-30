import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { captureLogs } from '../logging/capture.js';
import { routesDonneesTest } from './donnees-test-routes.js';
import { creerDonneesTestService } from './donnees-test-service.js';

const DEV = 'gateway.formation-ba-scpi-invest.dev.check-consulting.net';
const QUALIF = 'gateway.formation-ba-scpi-invest.qualif.check-consulting.net';
const ROUTE = '/outils/donnees-test/remise-a-zero';

function application() {
  const { log, lignes } = captureLogs();
  const viderDemandes = vi.fn().mockResolvedValue({ dossiers: 3, messagesTraites: 5 });
  const service = creerDonneesTestService({ viderDemandes }, log);
  const app = createApp(vi.fn(), log, { routeurs: [routesDonneesTest(service)] });
  return { app, viderDemandes, lignes };
}

describe('remise à zéro des données de test (dev)', () => {
  it.each([[DEV], ['localhost:8080']])('%s : demandes effacées, nombres renvoyés', async (host) => {
    const { app, viderDemandes, lignes } = application();
    const res = await request(app).post(ROUTE).set('Host', host).expect(200);
    expect(res.body).toEqual({ dossiers: 3, messagesTraites: 5 });
    expect(viderDemandes).toHaveBeenCalledOnce();
    expect(lignes).toContainEqual(
      expect.objectContaining({ layer: 'controller', route: ROUTE, status: 200 }),
    );
  });

  it.each([[QUALIF], ['backend']])('fermé ailleurs (%s) : 404, rien effacé', async (host) => {
    const { app, viderDemandes } = application();
    await request(app).post(ROUTE).set('Host', host).expect(404);
    expect(viderDemandes).not.toHaveBeenCalled();
  });
});
