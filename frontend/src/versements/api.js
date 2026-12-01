import { apiBase } from '../api.js';
import { appelAuthentifie } from '../auth.js';

// Versements programmés (US-17, SCPI-265), backend/src/versements/ :
//   lireContexteVersement() -> { scpis: [{ id, nom, prixPart, minimum, versementProgramme,
//     detientDesParts }], datePremierPrelevementMin } ; 403 si le KYC n'est pas validé
//   creerVersement(saisie) -> versement « Actif » avec son échéancier et, en première
//     souscription, le dossier de l'investissement initial ; 400 avec le message à afficher
export function lireContexteVersement(base = apiBase()) {
  return appelAuthentifie(`${base}/versements/contexte`);
}

export function creerVersement(saisie, base = apiBase()) {
  return appelAuthentifie(`${base}/versements`, { method: 'POST', corps: saisie });
}
