// US-19 « Voir les indicateurs de mon portefeuille » (SCPI-272), modèle C choisi par le BA
// (comme US-23, Q13) : trois indicateurs en tête du portefeuille, sur les SCPI et dossiers
// retenus par les filtres US-24, toujours depuis le début (la période d'affichage des revenus
// ne s'applique qu'au bloc « Mes revenus »).
//   1. Montant total investi : somme des investissements actifs (montantInvesti de US-20).
//   2. Revenus mensuels : revenus acquis du dernier mois terminé, avant fiscalité.
//   3. Revenus versés : cumul versé de tous les mois terminés, suivi de « En attente de
//      versement » (acquis pas encore versés : cumul acquis - cumul versé).
// Revenus calculés par revenusParMois (US-23) : mêmes chiffres que le bloc « Mes revenus ».
import { revenusParMois } from './revenus.js';

const arrondi = (valeur) => Math.round(valeur * 100) / 100;

// « 2026-11-17 » -> « 2026-10 » : dernier mois terminé
export function dernierMoisTermine(aujourdHui) {
  const [annee, mois] = aujourdHui.split('-').map(Number);
  return mois === 1 ? `${annee - 1}-12` : `${annee}-${String(mois - 1).padStart(2, '0')}`;
}

// Indicateurs des SCPI affichées. aujourdHui : « 2026-11-17 » (heure de Paris)
export function indicateurs(scpis, aujourdHui) {
  const investi = arrondi(scpis.reduce((total, s) => total + s.montantInvesti, 0));
  const fin = revenusParMois(scpis, aujourdHui).mois.at(-1);
  return {
    investi,
    mois: dernierMoisTermine(aujourdHui),
    revenusMensuels: fin?.acquis ?? 0,
    verse: fin?.cumulVerse ?? 0,
    enAttente: fin ? arrondi(Math.max(0, fin.cumulAcquis - fin.cumulVerse)) : 0,
  };
}
