// Appels du KYC au backend (US-04b), pour l'utilisateur connecté :
//   GET /connaissance-client -> { statut: 'en_cours' | 'complete', etape (1 à 6), reponses, valideLe }
// Suggestions d'adresses (étape « Coordonnées », France) :
//   GET /adresses?recherche=… -> { adresses: [{ libelle, adresse, codePostal, ville }] }
//   GET /adresses/communes?codePostal=… -> { communes: ['Lyon'] }
// Pièces justificatives (US-04c) :
//   GET /connaissance-client/pieces -> [{ type, nomFichier, format, taille, statut, deposeLe }]
import { appelConnecte, envoyerFichierConnecte } from '../auth.js';

// Écran qui suit la validation du KYC : le formulaire investisseur (US-05a)
export const ECRAN_APRES_KYC = '/formulaire-investisseur';

export function lireKyc() {
  return appelConnecte('/connaissance-client');
}

export function enregistrerKyc(etape, reponses) {
  return appelConnecte('/connaissance-client', { methode: 'PUT', corps: { etape, reponses } });
}

export function validerKyc() {
  return appelConnecte('/connaissance-client/validation', { methode: 'POST', corps: {} });
}

// Délai d'attente des suggestions (adresses, communes) : au-delà, l'appel est abandonné et
// la saisie reste libre, sans jamais bloquer « Suivant » (le backend attend lui-même le
// service national 3 s au plus)
export const DELAI_SUGGESTIONS_MS = 4000;

// Erreur si la réponse n'arrive pas dans le délai (service qui ne répond plus)
function avecDelai(appel, delai = DELAI_SUGGESTIONS_MS) {
  let minuterie;
  const depasse = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new Error('Service des adresses : délai dépassé')), delai);
  });
  return Promise.race([appel, depasse]).finally(() => clearTimeout(minuterie));
}

// Communes d'un code postal (France) ; erreur si le service ne répond pas (dans le délai) :
// l'écran passe alors en saisie libre
export async function suggererCommunes(codePostal) {
  const parametres = new URLSearchParams({ codePostal });
  const { communes } = await avecDelai(appelConnecte(`/adresses/communes?${parametres}`));
  return communes;
}

// Erreur si le service des adresses ne répond pas (dans le délai) : l'écran passe alors en
// saisie libre, l'adresse tapée est acceptée telle quelle
export async function suggererAdresses(recherche) {
  const parametres = new URLSearchParams({ recherche });
  const { adresses } = await avecDelai(appelConnecte(`/adresses?${parametres}`));
  return adresses;
}

export function listerPieces() {
  return appelConnecte('/connaissance-client/pieces');
}

// Le nom du fichier part dans l'adresse (?nom=…), le fichier dans le corps ;
// progression(part de 0 à 1) pendant l'envoi
export function deposerPiece(type, fichier, progression) {
  const nom = encodeURIComponent(fichier.name);
  return envoyerFichierConnecte(`/connaissance-client/pieces/${type}?nom=${nom}`, fichier, {
    progression,
  });
}

export function supprimerPiece(type) {
  return appelConnecte(`/connaissance-client/pieces/${type}`, { methode: 'DELETE' });
}
