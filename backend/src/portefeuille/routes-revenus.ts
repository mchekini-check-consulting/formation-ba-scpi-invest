import { Router, type RequestHandler } from 'express';
import { exigerConnexion, type FournisseurIdentite } from '../auth/fournisseur.js';
import type { RevenusRecusService } from './revenus-recus.js';

// Couche contrôleur des revenus reçus du portefeuille (US-18, SCPI-266), réservée à
// l'investisseur connecté :
//   GET /portefeuille/revenus -> { revenus: [{ id, scpiNom, numeroDossier, periodeDebut,
//     periodeFin, nombreParts, montant, verseLe }], total } : ses revenus versés par les
//     SCPI, du plus récent au plus ancien (liste vide et total 0 s'il n'en a aucun)
export function routesRevenusRecus(
  service: RevenusRecusService,
  fournisseur: FournisseurIdentite,
): Router {
  const routeur = Router();

  // Handler nommé : son nom est la « method » des logs du contrôleur
  const listerRevenusRecus: RequestHandler = async (_req, res) => {
    res.json(await service.listerRevenusRecus(res.locals.utilisateur.id));
  };

  routeur.get('/portefeuille/revenus', exigerConnexion(fournisseur), listerRevenusRecus);
  return routeur;
}
