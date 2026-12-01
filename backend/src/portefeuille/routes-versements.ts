import { Router, type RequestHandler } from 'express';
import { exigerConnexion, type FournisseurIdentite } from '../auth/fournisseur.js';
import type { VersementsPortefeuilleService } from './versements.js';

// Couche contrôleur des versements du portefeuille (US-21, SCPI-268), réservée à
// l'investisseur connecté :
//   GET /portefeuille/versements -> { versements: [...] } : ses versements programmés,
//     prochaine échéance la plus proche d'abord (liste vide s'il n'en a aucun)
export function routesVersementsPortefeuille(
  service: VersementsPortefeuilleService,
  fournisseur: FournisseurIdentite,
): Router {
  const routeur = Router();

  // Handler nommé : son nom est la « method » des logs du contrôleur
  const listerVersementsProgrammes: RequestHandler = async (_req, res) => {
    res.json(await service.listerVersements(res.locals.utilisateur.id));
  };

  routeur.get('/portefeuille/versements', exigerConnexion(fournisseur), listerVersementsProgrammes);
  return routeur;
}
