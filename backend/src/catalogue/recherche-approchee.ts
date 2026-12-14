// Recherche tolérante aux erreurs de saisie (demande BA « tolérance aux erreurs dans la
// recherche »), sur le nom de la SCPI et sa société de gestion. Même règle que l'écran
// (frontend/src/utils/rechercheApprochee.js : à garder identiques).
//   1. Accents et majuscules ignorés (normaliser, AN-12), ainsi que les espaces, tirets et
//      apostrophes : « IrokoZen », « iroko-zen » trouvent « Iroko Zen ».
//   2. Résultat EXACT : le texte tapé est contenu dans le nom (comme avant), ou chaque mot
//      tapé commence un mot du nom, dans n'importe quel ordre (« zen iroko »).
//   3. Résultat APPROCHANT : chaque mot tapé commence le nom à partir d'un de ses mots, avec
//      au plus fautesTolerees(mot) fautes (lettre en trop, en moins, changée, ou deux
//      lettres voisines inversées) : « Corun », « Coprum » -> « Corum ».
//   4. Les exacts avant les approchants (catalogue/service.ts).
import { normaliser } from './normalisation.js';

export type Niveau = 'exact' | 'approchant';

// Espaces, tirets et apostrophes : séparent les mots, ignorés pour la comparaison
const SEPARATEURS = /[\s\-‐‑–—'’‘`]+/u;

// Fautes tolérées selon la longueur du mot tapé (choix BA) : jusqu'à 2 lettres aucune,
// 3 ou 4 lettres une, 5 lettres et plus deux
export function fautesTolerees(mot: string): number {
  const longueur = [...mot].length;
  if (longueur <= 2) return 0;
  if (longueur <= 4) return 1;
  return 2;
}

// « Iroko-Zen » -> ['iroko', 'zen']
export function mots(texte: string): string[] {
  return normaliser(texte).split(SEPARATEURS).filter(Boolean);
}

// Nombre minimal de fautes pour que `mot` corresponde au début de `cible` (distance de
// Damerau-Levenshtein restreinte, sur les débuts de `cible`) ; s'arrête dès que toutes
// les possibilités dépassent `limite` (renvoie alors limite + 1)
export function fautesEnDebut(mot: string, cible: string, limite: number): number {
  const a = [...mot];
  const b = [...cible];
  let avantDerniere: number[] = [];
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

// Niveau de correspondance du texte tapé avec un libellé (nom ou société de gestion), ou
// null s'il ne correspond pas
export function niveau(texte: string, libelle: string): Niveau | null {
  const tapes = mots(texte);
  const cibles = mots(libelle);
  if (tapes.length === 0 || cibles.length === 0) return null;
  if (cibles.join('').includes(tapes.join(''))) return 'exact';
  if (tapes.every((t) => cibles.some((c) => c.startsWith(t)))) return 'exact';
  // Suite du libellé à partir de chacun de ses mots, sans séparateurs (« irokozne »)
  const suites = cibles.map((_, i) => cibles.slice(i).join(''));
  const approche = (t: string) => {
    const limite = fautesTolerees(t);
    return suites.some((suite) => fautesEnDebut(t, suite, limite) <= limite);
  };
  return tapes.every(approche) ? 'approchant' : null;
}

export type Candidat = { id: number; nom: string; gerant: string | null };

// SCPI trouvées : identifiants des exacts et des approchants (le meilleur niveau du nom et
// de la société de gestion), dans l'ordre reçu
export function classer(
  texte: string,
  candidats: Candidat[],
): { exacts: number[]; approchants: number[] } {
  const exacts: number[] = [];
  const approchants: number[] = [];
  for (const { id, nom, gerant } of candidats) {
    const niveaux = [niveau(texte, nom), niveau(texte, gerant ?? '')];
    if (niveaux.includes('exact')) exacts.push(id);
    else if (niveaux.includes('approchant')) approchants.push(id);
  }
  return { exacts, approchants };
}
