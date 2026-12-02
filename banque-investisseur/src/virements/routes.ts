import { Router, type RequestHandler } from 'express';
import { seulementEnDev } from '../environnement.js';
import { ErreurVirement, type ServiceVirements } from './service.js';

// Écran « Ma banque » (frontend, outils de test), dev et poste seulement :
//   GET  /virements -> { virements: virements émis, plus récent d'abord }
//   POST /virements { ibanBeneficiaire, bicBeneficiaire, montant, libelle }
//        -> 201 { virement } ; 400 saisie invalide (message à afficher), 503 sans Kafka
//   POST /remise-a-zero -> 200 { virements: nombre effacé, mouvements: nombre effacé (US-18) }
//        (bouton « Remettre à zéro les données de test » de l'écran « Boîte de la SCPI ») ;
//        viderAutres : les autres données de test de la banque (mouvements reçus, US-18)
// Ouvert sans connexion, comme les autres outils de test ; fermé (404) ailleurs qu'en dev.
export function routesVirements(
  service: ServiceVirements,
  viderAutres: () => Promise<Record<string, number>> = async () => ({}),
): Router {
  const routeur = Router();
  const lister: RequestHandler = async (_req, res) => {
    res.json({ virements: await service.liste() });
  };
  const emettre: RequestHandler = async (req, res) => {
    try {
      const virement = await service.emettre((req.body ?? {}) as Record<string, unknown>);
      res.status(201).json({ virement });
    } catch (err) {
      if (!(err instanceof ErreurVirement)) throw err;
      res.status(err.status).json({ message: err.message });
    }
  };
  routeur.get('/virements', seulementEnDev, lister);
  routeur.post('/virements', seulementEnDev, emettre);
  routeur.post('/remise-a-zero', seulementEnDev, async (_req, res) => {
    res.json({ ...(await service.remettreAZero()), ...(await viderAutres()) });
  });
  return routeur;
}
