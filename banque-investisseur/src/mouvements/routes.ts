import { Router } from 'express';
import { seulementEnDev } from '../environnement.js';
import type { ServiceMouvements } from './service.js';

// Écran « Ma banque » (frontend, outils de test), dev et poste seulement (US-18) :
//   GET /mouvements -> { mouvements: prélèvements et revenus reçus, plus récent d'abord }
// Ouvert sans connexion, comme les autres outils de test ; fermé (404) ailleurs qu'en dev.
export function routesMouvements(service: Pick<ServiceMouvements, 'liste'>): Router {
  const routeur = Router();
  routeur.get('/mouvements', seulementEnDev, async (_req, res) => {
    res.json({ mouvements: await service.liste() });
  });
  return routeur;
}
