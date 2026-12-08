// Bouton « Retour » vers l'écran d'où l'on vient (demande BA) : un lien qui ouvre un écran
// « enfant » (Investir, Simuler) depuis un autre écran que le menu lui passe l'adresse de
// cet écran dans ?retour= ; l'écran ouvert affiche alors « ← Retour au comparateur »,
// « ← Retour au catalogue »… dans son bandeau. Ouvert par le menu : pas de ?retour=.

// Libellé du bouton selon l'écran d'origine, du plus précis au plus général
const LIBELLES = [
  [/^\/catalogue\/[^/]+$/, 'Retour à la fiche'],
  [/^\/catalogue$/, 'Retour au catalogue'],
  [/^\/comparaison$/, 'Retour au comparateur'],
  [/^\/simulations$/, 'Retour à mes simulations'],
  [/^\/simulation$/, 'Retour à la simulation'],
  [/^\/investir\/[^/]+$/, 'Retour à l’investissement'],
  [/^\/portefeuille$/, 'Retour au portefeuille'],
];

// Adresse de l'écran cible avec celle de l'écran d'origine : avecRetour('/investir/3',
// '/comparaison?scpi=3,7') -> « /investir/3?retour=%2Fcomparaison%3Fscpi%3D3%2C7 »
export function avecRetour(cible, origine) {
  const separateur = cible.includes('?') ? '&' : '?';
  return `${cible}${separateur}retour=${encodeURIComponent(origine)}`;
}

// Adresse de l'écran affiché (pour la passer en ?retour= à l'écran suivant)
export const adresseDe = (location) => `${location.pathname}${location.search}`;

// Valeur de ?retour= -> { to, libelle } pour BandeauPage, ou undefined. Seulement une adresse
// de l'application (« /… ») : jamais un autre site (« //site », « https:… »).
export function lireRetour(valeur) {
  if (!valeur || !valeur.startsWith('/') || valeur.startsWith('//') || valeur.includes('\\')) {
    return undefined;
  }
  const chemin = valeur.split(/[?#]/)[0];
  const trouve = LIBELLES.find(([motif]) => motif.test(chemin));
  return { to: valeur, libelle: trouve ? trouve[1] : 'Retour' };
}
