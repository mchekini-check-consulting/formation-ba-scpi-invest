import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { FournisseurIdentite } from '../auth/fournisseur.js';
import { captureLogs } from '../logging/capture.js';
import type { EstimationPortefeuilleService } from './estimation-portefeuille.js';
import { routesEstimationPortefeuille } from './routes-estimation-portefeuille.js';

function application(
  estimerPortefeuille: EstimationPortefeuilleService['estimerPortefeuille'],
  connecte = true,
) {
  const fournisseur: FournisseurIdentite = {
    creerCompte: vi.fn(),
    connecter: vi.fn(),
    identifiantDe: vi.fn(),
    utilisateurConnecte: vi
      .fn()
      .mockResolvedValue(connecte ? { id: 'u1', email: 'jean@exemple.fr' } : null),
  };
  const { log } = captureLogs();
  return createApp(vi.fn(), log, {
    routeurs: [routesEstimationPortefeuille({ estimerPortefeuille }, fournisseur)],
  });
}

describe("route de l'estimation fiscale du portefeuille (US-07)", () => {
  it("GET /estimation-fiscale/portefeuille : estimation de l'investisseur connecté", async () => {
    const estimation = { impot: 472 };
    const estimerPortefeuille = vi.fn().mockResolvedValue(estimation);
    await request(application(estimerPortefeuille))
      .get('/estimation-fiscale/portefeuille')
      .set('Authorization', 'Bearer jeton')
      .expect(200, estimation);
    expect(estimerPortefeuille).toHaveBeenCalledWith('u1');
  });

  it('sans connexion : 401, service non appelé', async () => {
    const estimerPortefeuille = vi.fn();
    await request(application(estimerPortefeuille, false))
      .get('/estimation-fiscale/portefeuille')
      .expect(401);
    expect(estimerPortefeuille).not.toHaveBeenCalled();
  });
});
