import { Router, type RequestHandler } from 'express';
import { exigerConnexion, type FournisseurIdentite } from '../auth/fournisseur.js';
import type { VersementsService } from './service.js';

// Couche contrôleur des versements programmés (US-17, SCPI-265), réservée à l'investisseur
// connecté au KYC validé :
//   GET  /versements/contexte -> { scpis: [{ id, nom, prixPart, minimum, versementProgramme,
//                                detientDesParts }], datePremierPrelevementMin } ;
//                                403 KYC non validé
//   POST /versements          { scpiId, parcours, partsInitiales, nombreParts,
//                                intervalleMois, datePremierPrelevement, iban,
//                                mandatAccepte } -> 201 versement « Actif », échéancier et
//                                dossier de l'investissement initial (première souscription) ;
//                                400 { message, erreurs } ; 403 ; 404 SCPI absente ;
//                                422 prix de part inconnu
// Valeurs saisies (dont l'IBAN) : jamais dans les logs.
export function routesVersements(
  service: VersementsService,
  fournisseur: FournisseurIdentite,
): Router {
  const routeur = Router();
  const connecte = exigerConnexion(fournisseur);

  // Un handler nommé par action : son nom est la « method » des logs du contrôleur
  const lireContexteVersement: RequestHandler = async (_req, res) => {
    res.json(await service.contexte(res.locals.utilisateur.id));
  };
  const creerVersement: RequestHandler = async (req, res) => {
    res.status(201).json(await service.creer(res.locals.utilisateur.id, req.body ?? {}));
  };

  routeur.get('/versements/contexte', connecte, lireContexteVersement);
  routeur.post('/versements', connecte, creerVersement);
  return routeur;
}
