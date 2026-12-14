// Recherche tolérante aux erreurs de saisie (demande BA « tolérance aux erreurs dans la
// recherche ») des listes filtrées dans le navigateur : « Ajouter une SCPI » (Simuler,
// Comparateur) et sociétés de gestion du panneau des filtres du Catalogue. Même règle que
// la recherche du Catalogue (backend/src/catalogue/recherche-approchee.ts : à garder
// identiques).
//   1. Accents, majuscules, espaces, tirets et apostrophes ignorés : « IrokoZen »,
//      « iroko-zen » trouvent « Iroko Zen ».
//   2. EXACT : le texte tapé est contenu dans le libellé, ou chaque mot tapé commence un mot
//      du libellé, dans n'importe quel ordre (« zen iroko »).
//   3. APPROCHANT : chaque mot tapé commence le libellé à partir d'un de ses mots, avec au
//      plus fautesTolerees(mot) fautes (lettre en trop, en moins, changée, ou deux lettres
//      voisines inversées) : « Corun », « Coprum » -> « Corum ».
//   4. Les exacts avant les approchants (rechercher).

// Espaces, tirets et apostrophes : séparent les mots, ignorés pour la comparaison
const SEPARATEURS = /[\s\-‐‑–—'’‘`]+/u;

const LIGATURES = [
  ['œ', 'oe'],
  ['æ', 'ae'],
];

// Fautes tolérées selon la longueur du mot tapé (choix BA) : jusqu'à 2 lettres aucune,
// 3 ou 4 lettres une, 5 lettres et plus deux
export function fautesTolerees(mot) {
  const longueur = [...mot].length;
  if (longueur <= 2) return 0;
  if (longueur <= 4) return 1;
  return 2;
}

// « Iroko-Zen » -> ['iroko', 'zen'] ; « Cœur » -> ['coeur']
export function mots(texte) {
  let normalise = texte
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLocaleLowerCase('fr')
    .replaceAll('ø', 'o');
  for (const [ligature, lettres] of LIGATURES) normalise = normalise.replaceAll(ligature, lettres);
  return normalise.split(SEPARATEURS).filter(Boolean);
}

// Nombre minimal de fautes pour que `mot` corresponde au début de `cible` (distance de
// Damerau-Levenshtein restreinte, sur les débuts de `cible`) ; s'arrête dès que toutes les
// possibilités dépassent `limite` (renvoie alors limite + 1)
export function fautesEnDebut(mot, cible, limite) {
  const a = [...mot];
  const b = [...cible];
  let avantDerniere = [];
  let precedente = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      let valeur = Math.min(precedente[j] + 1, ligne[j - 1] + 1, precedente[j - 1] + cout);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        valeur = Math.min(valeur, avantDerniere[j - 2] + 1);
      }
      ligne.push(valeur);
    }
    if (Math.min(...ligne) > limite) return limite + 1;
    avantDerniere = precedente;
    precedente = ligne;
  }
  return Math.min(...precedente);
}

// 'exact', 'approchant' ou null (le libellé ne correspond pas au texte tapé)
export function niveau(texte, libelle) {
  const tapes = mots(texte);
  const cibles = mots(libelle);
  if (tapes.length === 0 || cibles.length === 0) return null;
  if (cibles.join('').includes(tapes.join(''))) return 'exact';
  if (tapes.every((t) => cibles.some((c) => c.startsWith(t)))) return 'exact';
  // Suite du libellé à partir de chacun de ses mots, sans séparateurs (« irokozne »)
  const suites = cibles.map((_, i) => cibles.slice(i).join(''));
  const approche = (t) => {
    const limite = fautesTolerees(t);
    return suites.some((suite) => fautesEnDebut(t, suite, limite) <= limite);
  };
  return tapes.every(approche) ? 'approchant' : null;
}

// Éléments dont le libellé correspond au texte tapé : les exacts, puis les approchants,
// chaque groupe dans l'ordre reçu (texte vide : tous)
export function rechercher(elements, texte, libelle = (e) => e) {
  if (mots(texte).length === 0) return elements;
  const exacts = [];
  const approchants = [];
  for (const element of elements) {
    const trouve = niveau(texte, libelle(element));
    if (trouve === 'exact') exacts.push(element);
    else if (trouve === 'approchant') approchants.push(element);
  }
  return [...exacts, ...approchants];
}
