import { Router, type RequestHandler } from 'express';
import type { DonneesTestService } from './donnees-test-service.js';
import { seulementEnDev } from './environnement.js';

// Couche contrôleur de la remise à zéro des données de test, en dev et en local seulement
// (404 ailleurs) :
//   POST /outils/donnees-test/remise-a-zero -> 200 { dossiers, messagesTraites, revenus } (nombres
//   de lignes effacées)
//   POST /outils/donnees-test/date-depot { numero, date } -> 200 { numero, demandeLe } (US-18 :
//   date de dépôt du dossier antidatée, même année) ; 400 saisie ou date incohérente ;
//   404 dossier inconnu
export function routesDonneesTest(service: DonneesTestService): Router {
  const routeur = Router();
  const remettreAZero: RequestHandler = async (_req, res) => {
    res.json(await service.remettreAZero());
  };
  routeur.post('/outils/donnees-test/remise-a-zero', seulementEnDev, remettreAZero);
  const antidaterDossier: RequestHandler = async (req, res) => {
    const { numero, date } = (req.body ?? {}) as Record<string, unknown>;
    res.json(await service.antidater(numero, date));
  };
  routeur.post('/outils/donnees-test/date-depot', seulementEnDev, antidaterDossier);
  return routeur;
}
