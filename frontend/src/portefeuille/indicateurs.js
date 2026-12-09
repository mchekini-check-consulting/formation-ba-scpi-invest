// US-19 « Voir les indicateurs de mon portefeuille » (SCPI-272), modèle C choisi par le BA
// (comme US-23, Q13) : trois indicateurs en tête du portefeuille, sur les SCPI et dossiers
// retenus par les filtres US-24, toujours depuis le début (la période d'affichage des revenus
// ne s'applique qu'au bloc « Mes revenus »).
//   1. Montant total investi : somme des investissements actifs (montantInvesti de US-20).
//   2. Revenus mensuels estimés : revenus acquis du dernier mois terminé, avant fiscalité.
//   3. Revenus versés : total des revenus réellement reçus (US-18 ; décision du référent,
//      09/12/2026), suivi de « En attente de versement (estimé) » : acquis estimé pas encore
//      versé (cumul acquis - cumul versé, jamais négatif).
// Revenus calculés par revenusParMois (US-23) : mêmes chiffres que le bloc « Mes revenus ».
import { revenusParMois } from './revenus.js';

const arrondi = (valeur) => Math.round(valeur * 100) / 100;

// « 2026-11-17 » -> « 2026-10 » : dernier mois terminé
export function dernierMoisTermine(aujourdHui) {
  const [annee, mois] = aujourdHui.split('-').map(Number);
  return mois === 1 ? `${annee - 1}-12` : `${annee}-${String(mois - 1).padStart(2, '0')}`;
}

// Indicateurs des SCPI affichées. versements : revenus reçus des dossiers retenus, null s'ils
// ne sont pas connus (versé et en attente valent alors null). aujourdHui : « 2026-11-17 »
// (heure de Paris)
export function indicateurs(scpis, versements, aujourdHui) {
  const investi = arrondi(scpis.reduce((total, s) => total + s.montantInvesti, 0));
  const { mois } = revenusParMois(scpis, versements, aujourdHui);
  const termine = dernierMoisTermine(aujourdHui);
  const fin = mois.at(-1);
  const connu = versements !== null;
  return {
    investi,
    mois: termine,
    revenusMensuels: mois.find((m) => m.mois === termine)?.acquis ?? 0,
    verse: connu ? (fin?.cumulVerse ?? 0) : null,
    enAttente: connu
      ? arrondi(Math.max(0, (fin?.cumulAcquis ?? 0) - (fin?.cumulVerse ?? 0)))
      : null,
  };
}
