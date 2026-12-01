import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { FournisseurIdentite } from '../auth/fournisseur.js';
import { captureLogs } from '../logging/capture.js';
import { routesVersementsPortefeuille } from './routes-versements.js';
import {
  creerVersementsPortefeuilleService,
  type VersementsPortefeuilleService,
} from './versements.js';

const UTILISATEUR = { id: 'u1', email: 'jean@exemple.fr' };

function application(service: Partial<VersementsPortefeuilleService>, connecte = true) {
  const fournisseur: FournisseurIdentite = {
    creerCompte: vi.fn(),
    connecter: vi.fn(),
    identifiantDe: vi.fn(),
    utilisateurConnecte: vi.fn().mockResolvedValue(connecte ? UTILISATEUR : null),
  };
  const { log, lignes } = captureLogs();
  const app = createApp(vi.fn(), log, {
    routeurs: [routesVersementsPortefeuille(service as VersementsPortefeuilleService, fournisseur)],
  });
  return { app, lignes };
}

describe('routes des versements du portefeuille (US-21, SCPI-268)', () => {
  it('GET /portefeuille/versements : versements de l’investisseur connecté', async () => {
    const reponse = { versements: [] };
    const listerVersements = vi.fn().mockResolvedValue(reponse);
    const { app, lignes } = application({ listerVersements });

    await request(app)
      .get('/portefeuille/versements')
      .set('Authorization', 'Bearer jeton')
      .expect(200, reponse);

    expect(listerVersements).toHaveBeenCalledWith('u1');
    expect(lignes.at(-1)).toMatchObject({
      layer: 'controller',
      method: 'listerVersementsProgrammes',
    });
  });

  it('logs métier : comptages seulement, sans montant ni nom de SCPI', async () => {
    const service = creerVersementsPortefeuilleService({
      versements: vi.fn().mockResolvedValue([
        {
          id: 1,
          scpiId: 7,
          scpiNom: 'Iroko Zen',
          nombreParts: 1,
          montant: 4321,
          intervalleMois: 3,
          prochaineEcheanceLe: '2026-12-05',
          cumulVerse: 8642,
          statut: 'actif',
          dernierPrelevementLe: '2026-09-05',
          dernierPrelevementResultat: 'rejete',
          dernierPrelevementMotif: 'Provision insuffisante',
        },
      ]),
    });
    const { app, lignes } = application(service);

    await request(app)
      .get('/portefeuille/versements')
      .set('Authorization', 'Bearer jeton')
      .expect(200);

    expect(lignes.at(-1)).toMatchObject({ nombreVersements: 1, nombreRejets: 1 });
    const texte = JSON.stringify(lignes);
    expect(texte).not.toContain('Iroko Zen');
    expect(texte).not.toContain('4321');
    expect(texte).not.toContain('Provision insuffisante');
  });

  it('non connecté : 401', async () => {
    const listerVersements = vi.fn();
    const { app } = application({ listerVersements }, false);
    await request(app).get('/portefeuille/versements').expect(401);
    expect(listerVersements).not.toHaveBeenCalled();
  });
});
