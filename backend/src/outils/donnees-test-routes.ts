import { Router, type RequestHandler } from 'express';
import type { DonneesTestService } from './donnees-test-service.js';
import { seulementEnDev } from './environnement.js';

// Couche contrôleur de la remise à zéro des données de test, en dev et en local seulement
// (404 ailleurs) :
//   POST /outils/donnees-test/remise-a-zero -> 200 { dossiers, messagesTraites } (nombres
//   de lignes effacées)
export function routesDonneesTest(service: DonneesTestService): Router {
  const routeur = Router();
  const remettreAZero: RequestHandler = async (_req, res) => {
    res.json(await service.remettreAZero());
  };
  routeur.post('/outils/donnees-test/remise-a-zero', seulementEnDev, remettreAZero);
  return routeur;
}
