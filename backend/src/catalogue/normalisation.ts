// AN-12 : recherche du Catalogue insensible aux accents et aux majuscules, sur le nom de la
// SCPI et sa société de gestion. Le texte tapé est normalisé ici (normaliser) ; la même
// transformation est faite en SQL sur les colonnes (db/depots.ts, sans l'extension
// unaccent : translate() avec les lettres ci-dessous, puis lower()).

// Recherche lancée à partir de 2 caractères (même seuil que l'écran, RECHERCHE_MIN de
// frontend/src/catalogue/useRecherche.js) ; en dessous, aucune SCPI
export const RECHERCHE_MIN = 2;

// Lettres accentuées (minuscules et majuscules) et leur lettre sans accent, une pour une
// (même longueur : utilisées par translate() en SQL)
export const LETTRES_ACCENTUEES =
  'àáâãäåāçćčèéêëēěìíîïīñńòóôõöøōùúûüūýÿžšÀÁÂÃÄÅĀÇĆČÈÉÊËĒĚÌÍÎÏĪÑŃÒÓÔÕÖØŌÙÚÛÜŪÝŸŽŠ';
export const LETTRES_SANS_ACCENT = [...LETTRES_ACCENTUEES]
  .map((lettre) => (lettre === 'ø' ? 'o' : lettre === 'Ø' ? 'O' : retirerAccents(lettre)))
  .join('');

// Ligatures : une lettre -> deux (replace() en SQL, pas translate())
export const LIGATURES: [string, string][] = [
  ['œ', 'oe'],
  ['Œ', 'oe'],
  ['æ', 'ae'],
  ['Æ', 'ae'],
];

function retirerAccents(texte: string): string {
  return texte.normalize('NFD').replace(/\p{M}/gu, '');
}

// « Upéka » -> « upeka », « Arkéa REIM » -> « arkea reim », « Cœur » -> « coeur »
export function normaliser(texte: string): string {
  let resultat = retirerAccents(texte).replace(/ø/g, 'o').replace(/Ø/g, 'O');
  for (const [ligature, lettres] of LIGATURES) resultat = resultat.replaceAll(ligature, lettres);
  return resultat.toLowerCase();
}
