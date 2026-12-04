import { matchPath } from 'react-router';
import { CHEMIN_MISE_A_JOUR } from './rappel.js';

// Animation d'arrivée d'un écran (<ViewTransition> de Routeur.jsx, réglages dans
// index.css). Les écrans connectés (sidebar + bandeau commun) s'affichent directement,
// sans fondu : sinon l'ancien bandeau reste visible sous le nouveau pendant l'animation.
// Les autres écrans (accueil, connexion, inscription, KYC, pages légales…) gardent le fondu.
const ECRANS_CONNECTES = [
  '/catalogue',
  '/catalogue/:id',
  '/investir/:id',
  '/demandes/:id',
  '/comparaison',
  '/simulation',
  '/simulations',
  '/profil',
  CHEMIN_MISE_A_JOUR,
  '/fiscalite',
  '/portefeuille',
  '/versements/nouveau',
];

export function classeEntree(pathname) {
  return ECRANS_CONNECTES.some((chemin) => matchPath(chemin, pathname))
    ? 'ecran-direct'
    : 'ecran-entre';
}
