import { Router, type RequestHandler } from 'express';
import { exigerConnexion, type FournisseurIdentite } from '../auth/fournisseur.js';
import type { EstimationPortefeuilleService } from './estimation-portefeuille.js';

// Couche contrôleur de l'estimation fiscale du portefeuille (US-07, SCPI-256), écran
// « Mes informations fiscales », réservée à l'investisseur connecté :
//   GET /estimation-fiscale/portefeuille
//     -> même réponse que POST /estimation-fiscale (routes-estimation.ts), calculée sur ses
//        investissements actifs des 12 prochains mois, + periode: { debut, fin }
// Rien n'est enregistré.
export function routesEstimationPortefeuille(
  service: EstimationPortefeuilleService,
  fournisseur: FournisseurIdentite,
): Router {
  const routeur = Router();

  // Handler nommé : son nom est la « method » des logs du contrôleur
  const estimerPortefeuille: RequestHandler = async (_req, res) => {
    res.json(await service.estimerPortefeuille(res.locals.utilisateur.id));
  };

  routeur.get(
    '/estimation-fiscale/portefeuille',
    exigerConnexion(fournisseur),
    estimerPortefeuille,
  );
  return routeur;
}
