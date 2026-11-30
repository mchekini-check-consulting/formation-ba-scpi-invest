// US-07 « Voir l'estimation fiscale de mes revenus de SCPI » (SCPI-256), bloc de l'écran
// « Mes informations fiscales » : appel au backend (backend/src/fiscalite/
// estimation-portefeuille.ts, tout le calcul y est fait) et textes du bloc.
import { apiBase } from '../api.js';
import { appelAuthentifie } from '../auth.js';

export const TITRE_ESTIMATION = 'Estimation fiscale de mes revenus de SCPI';
// Règle 8 : texte de la bannière sans informations fiscales
export const BANNIERE_FORFAIT =
  'Estimation calculée avec un taux forfaitaire de 30 %, faute d’informations fiscales. Renseignez vos informations fiscales pour un calcul personnalisé.';
export const AUCUN_REVENU =
  'Aucun investissement actif ne vous verse de revenus sur cette période : il n’y a pas d’impôt à estimer.';
export const ECHEC_ESTIMATION =
  'L’estimation fiscale n’a pas pu être calculée. Réessayez dans quelques instants.';

const ESPACE = ' '; // insécable

// Estimation des revenus des 12 prochains mois de l'investisseur connecté
export function estimerPortefeuille(base = apiBase()) {
  return appelAuthentifie(`${base}/estimation-fiscale/portefeuille`);
}

// « 2026-12-01 » -> « décembre 2026 »
function mois(iso) {
  const [annee, numero] = iso.split('-').map(Number);
  return new Date(annee, numero - 1, 1).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  });
}

// { debut: '2026-12-01', fin: '2027-11-30' } -> « de décembre 2026 à novembre 2027 »
export function libellePeriode({ debut, fin }) {
  return `de ${mois(debut)} à ${mois(fin)}`;
}

// Tranche du barème : 30 -> « 30 % » (sans décimales, comme le barème)
export function formaterTmi(taux) {
  return `${taux.toLocaleString('fr-FR')}${ESPACE}%`;
}

// Règle 9 : « 11 % → 30 % » si la TMI avec SCPI dépasse celle sans SCPI, sinon « 30 % »
export function libelleTmi(sansScpi, avecScpi) {
  return avecScpi > sansScpi
    ? `${formaterTmi(sansScpi)} → ${formaterTmi(avecScpi)}`
    : formaterTmi(avecScpi);
}
