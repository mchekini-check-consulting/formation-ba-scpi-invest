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
  const viderDemandes = vi.fn().mockResolvedValue({ dossiers: 3, messagesTraites: 5, revenus: 2 });
  const service = creerDonneesTestService(
    {
      viderDemandes,
      datesDossier: vi.fn().mockResolvedValue({
        demandeLe: new Date('2026-12-02T09:00:00Z'),
        accuseReceptionLe: null,
        paiementLe: null,
      }),
      changerDateDepot: vi.fn(async (_id: number, jour: string) => new Date(`${jour}T09:00:00Z`)),
    },
    log,
    () => new Date('2026-12-02T11:00:00Z'),
  );
  const app = createApp(vi.fn(), log, { routeurs: [routesDonneesTest(service)] });
  return { app, viderDemandes, lignes };
}

describe('remise à zéro des données de test (dev)', () => {
  it.each([[DEV], ['localhost:8080']])('%s : demandes effacées, nombres renvoyés', async (host) => {
    const { app, viderDemandes, lignes } = application();
    const res = await request(app).post(ROUTE).set('Host', host).expect(200);
    expect(res.body).toEqual({ dossiers: 3, messagesTraites: 5, revenus: 2 });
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

describe('antidater la date de dépôt (US-18, dev)', () => {
  const ROUTE_DATE = '/outils/donnees-test/date-depot';

  it('dev : 200 avec le numéro et la nouvelle date', async () => {
    const { app } = application();
    const res = await request(app)
      .post(ROUTE_DATE)
      .set('Host', DEV)
      .send({ numero: 'BS-2026-000010', date: '2026-01-15' })
      .expect(200);
    expect(res.body).toEqual({ numero: 'BS-2026-000010', demandeLe: '2026-01-15T09:00:00.000Z' });
  });

  it('date incohérente : 400 avec le message', async () => {
    const { app } = application();
    const res = await request(app)
      .post(ROUTE_DATE)
      .set('Host', DEV)
      .send({ numero: 'BS-2026-000010', date: '2025-06-01' })
      .expect(400);
    expect(res.body.message).toContain('même année');
  });

  it('fermé ailleurs qu’en dev : 404', async () => {
    const { app } = application();
    const res = await request(app)
      .post(ROUTE_DATE)
      .set('Host', QUALIF)
      .send({ numero: 'BS-2026-000010', date: '2026-01-15' });
    expect(res.status).toBe(404);
  });
});
