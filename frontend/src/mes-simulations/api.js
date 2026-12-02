import { apiBase } from '../api.js';
import { appelAuthentifie } from '../auth.js';

// Simulations enregistrées de l'investisseur (backend/src/mes-simulations/). Simulation :
// { id, nom, note, lignes, montant, revenusNetsAn, duree, creeLe, modifieLe }.
//   lister() -> simulations, plus récentes d'abord ; lire(id) -> simulation (404 si absente)
//   enregistrer(saisie) / mettreAJour(id, saisie), saisie = { nom, note, lignes, montant,
//     revenusNetsAn, duree } -> simulation ; 400 avec le message à afficher
//   renommer(id, nom) ; dupliquer(id) -> copie « <nom> (copie) » ; supprimer(id)
const url = (base, id = '') => `${base}/simulations${id === '' ? '' : `/${id}`}`;

export function listerSimulations(base = apiBase()) {
  return appelAuthentifie(url(base));
}

export function lireSimulation(id, base = apiBase()) {
  return appelAuthentifie(url(base, id));
}

export function enregistrerSimulation(saisie, base = apiBase()) {
  return appelAuthentifie(url(base), { method: 'POST', corps: saisie });
}

export function mettreAJourSimulation(id, saisie, base = apiBase()) {
  return appelAuthentifie(url(base, id), { method: 'PUT', corps: saisie });
}

export function renommerSimulation(id, nom, base = apiBase()) {
  return appelAuthentifie(url(base, id), { method: 'PATCH', corps: { nom } });
}

export function dupliquerSimulation(id, base = apiBase()) {
  return appelAuthentifie(`${url(base, id)}/copie`, { method: 'POST' });
}

export function supprimerSimulation(id, base = apiBase()) {
  return appelAuthentifie(url(base, id), { method: 'DELETE' });
}

// Les appels ensemble, remplaçables dans les tests des écrans
export const API_SIMULATIONS = {
  lister: listerSimulations,
  lire: lireSimulation,
  enregistrer: enregistrerSimulation,
  mettreAJour: mettreAJourSimulation,
  renommer: renommerSimulation,
  dupliquer: dupliquerSimulation,
  supprimer: supprimerSimulation,
};
