import { Router, type RequestHandler } from 'express';
import { exigerConnexion, type FournisseurIdentite } from '../auth/fournisseur.js';
import type { MesSimulationsService } from './service.js';

// Couche contrôleur des simulations enregistrées, réservée à l'investisseur connecté.
// Simulation : { id, nom, note, lignes, montant, revenusNetsAn, duree, creeLe, modifieLe }.
//   GET    /simulations             -> simulations, plus récentes d'abord
//   GET    /simulations/:id         -> simulation (pour la rouvrir) ; 404
//   POST   /simulations             { nom, note, lignes: [{ scpiId, parts, type,
//                                    dureeDemembrement, duree }], montant, revenusNetsAn,
//                                    duree } -> 201 ; 400 { message, erreurs }
//   PUT    /simulations/:id         même corps -> simulation mise à jour ; 400 ; 404
//   PATCH  /simulations/:id         { nom } -> simulation renommée ; 400 ; 404
//   POST   /simulations/:id/copie   -> 201 copie « <nom> (copie) » ; 404
//   DELETE /simulations/:id         -> 204 ; 404
// 404 : simulation absente ou d'un autre investisseur.
export function routesMesSimulations(
  service: MesSimulationsService,
  fournisseur: FournisseurIdentite,
): Router {
  const routeur = Router();
  const connecte = exigerConnexion(fournisseur);
  const moi = (res: Parameters<RequestHandler>[1]): string => res.locals.utilisateur.id;

  // Un handler nommé par action : son nom est la « method » des logs du contrôleur
  const listerSimulations: RequestHandler = async (_req, res) => {
    res.json(await service.lister(moi(res)));
  };
  const lireSimulation: RequestHandler = async (req, res) => {
    res.json(await service.lire(moi(res), req.params.id));
  };
  const enregistrerSimulation: RequestHandler = async (req, res) => {
    res.status(201).json(await service.enregistrer(moi(res), req.body ?? {}));
  };
  const mettreAJourSimulation: RequestHandler = async (req, res) => {
    res.json(await service.mettreAJour(moi(res), req.params.id, req.body ?? {}));
  };
  const renommerSimulation: RequestHandler = async (req, res) => {
    res.json(await service.renommer(moi(res), req.params.id, req.body ?? {}));
  };
  const dupliquerSimulation: RequestHandler = async (req, res) => {
    res.status(201).json(await service.dupliquer(moi(res), req.params.id));
  };
  const supprimerSimulation: RequestHandler = async (req, res) => {
    await service.supprimer(moi(res), req.params.id);
    res.status(204).end();
  };

  routeur.get('/simulations', connecte, listerSimulations);
  routeur.get('/simulations/:id', connecte, lireSimulation);
  routeur.post('/simulations', connecte, enregistrerSimulation);
  routeur.put('/simulations/:id', connecte, mettreAJourSimulation);
  routeur.patch('/simulations/:id', connecte, renommerSimulation);
  routeur.post('/simulations/:id/copie', connecte, dupliquerSimulation);
  routeur.delete('/simulations/:id', connecte, supprimerSimulation);
  return routeur;
}
