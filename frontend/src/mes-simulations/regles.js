// Simulations enregistrées, sans affichage : utilisées par l'écran Simuler (fenêtre
// « Enregistrer la simulation », réouverture) et par l'écran « Mes simulations » (recherche,
// tri). La saisie (lignes) est gardée pour rouvrir la simulation ; montant, revenus nets par
// an et durée sont le résultat du moment de l'enregistrement (backend/src/mes-simulations/).
import {
  changerType,
  nouvelleLigne,
  PLEINE_PROPRIETE,
  typesProposes,
} from '../simulation/calculs.js';
import { accord, pluriel } from '../utils/pluriel.js';

export const NOM_MAX = 80;
// Enregistrement d'une simulation rouverte (décision BA) : la mettre à jour, ou en créer une
export const MISE_A_JOUR = 'mise-a-jour';
export const NOUVELLE = 'nouvelle';
export const NOTE_MAX = 200;

export const LISTE_INDISPONIBLE = 'Vos simulations enregistrées sont momentanément indisponibles.';
export const SIMULATION_INTROUVABLE = 'Cette simulation enregistrée est introuvable.';

const FUSEAU = { timeZone: 'Europe/Paris' };
const ENTIER = new Intl.NumberFormat('fr-FR');

// « 02/12/2026 » (date d'un horodatage ISO, en heure de Paris)
export const formaterJour = (iso) => new Date(iso).toLocaleDateString('fr-FR', FUSEAU);

export const libelleAns = (n) => pluriel(n, 'an');
const libelleParts = (n) => `${ENTIER.format(n)} ${accord(n, 'part')}`;

// Nom proposé dans la fenêtre « Enregistrer la simulation », à partir des SCPI et de la
// durée (la plus longue des lignes) : « Activimmo 1 000 parts — 10 ans », ou avec plusieurs
// SCPI « Activimmo + 1 autre SCPI — 15 ans »
export function nomPropose(lignes, duree) {
  if (!lignes.length) return '';
  const [premiere] = lignes;
  const autres = new Set(lignes.map((l) => l.nom)).size - 1;
  let debut = premiere.nom;
  if (lignes.length === 1) debut = `${premiere.nom} ${libelleParts(premiere.parts)}`;
  else if (autres > 0) debut = `${premiere.nom} + ${pluriel(autres, 'autre')} SCPI`;
  return `${debut} — ${libelleAns(duree)}`.slice(0, NOM_MAX);
}

const partsValides = (texte) => /^\d+$/.test(texte ?? '') && Number(texte) > 0;

// Lignes envoyées au backend : celles dont la SCPI est choisie et le nombre de parts valide
export const lignesAEnregistrer = (lignes) =>
  lignes
    .filter((l) => l.scpi !== null && partsValides(l.parts))
    .map((l) => ({
      scpiId: l.scpi,
      parts: Number(l.parts),
      type: l.type,
      dureeDemembrement: l.type === PLEINE_PROPRIETE ? null : l.dureeDemembrement,
      duree: l.duree,
    }));

// Ligne de l'écran Simuler reconstruite depuis une ligne enregistrée. Démembrement : repris
// s'il est encore proposé pour la SCPI (sinon pleine propriété), avec sa durée si elle
// existe encore dans le référentiel (sinon la première).
function ligneDe(enregistree, scpi) {
  const ligne = { ...nouvelleLigne(scpi.id, String(enregistree.parts)), duree: enregistree.duree };
  const proposes = typesProposes(scpi).map((t) => t.code);
  if (enregistree.type === PLEINE_PROPRIETE || !proposes.includes(enregistree.type)) return ligne;
  return changerType(
    { ...ligne, dureeDemembrement: enregistree.dureeDemembrement },
    enregistree.type,
    scpi,
  );
}

// Réouverture : lignes des SCPI encore simulables ; retirees = nombre de lignes écartées
export function rouvrir(simulation, scpis) {
  const parId = new Map(scpis.map((s) => [s.id, s]));
  const gardees = simulation.lignes.filter((l) => parId.has(l.scpiId));
  return {
    lignes: gardees.map((l) => ligneDe(l, parId.get(l.scpiId))),
    retirees: simulation.lignes.length - gardees.length,
  };
}

export const messageRetirees = (n) =>
  n === 1
    ? '1 SCPI de cette simulation n’est plus disponible : elle a été retirée.'
    : `${n} SCPI de cette simulation ne sont plus disponibles : elles ont été retirées.`;

// SCPI de la simulation (sans doublon, dans l'ordre des lignes), avec leur nom quand la SCPI
// est connue
export function scpisDe(simulation, noms) {
  const ids = [...new Set(simulation.lignes.map((l) => l.scpiId))];
  return ids.filter((id) => noms.has(id)).map((id) => ({ id, nom: noms.get(id) }));
}

const sansAccent = (texte) =>
  texte
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('fr');

// Recherche : le texte saisi dans le nom de la simulation ou le nom d'une de ses SCPI
// (majuscules et accents ignorés)
export function filtrer(simulations, recherche, noms) {
  const cherche = sansAccent(recherche.trim());
  if (!cherche) return simulations;
  return simulations.filter((s) =>
    [s.nom, ...scpisDe(s, noms).map((scpi) => scpi.nom)].some((texte) =>
      sansAccent(texte).includes(cherche),
    ),
  );
}

// Tri (décision BA) : plus récentes par défaut
const parDate = (a, b) => a.creeLe.localeCompare(b.creeLe) || a.id - b.id;
const parNombre = (cle) => (a, b) => (a[cle] ?? -1) - (b[cle] ?? -1);
export const TRIS = [
  { code: 'recentes', libelle: 'Plus récentes', comparer: (a, b) => parDate(b, a) },
  { code: 'anciennes', libelle: 'Plus anciennes', comparer: parDate },
  { code: 'nom', libelle: 'Nom (A → Z)', comparer: (a, b) => a.nom.localeCompare(b.nom, 'fr') },
  { code: 'montant', libelle: 'Montant', comparer: (a, b) => parNombre('montant')(b, a) },
  {
    code: 'revenus',
    libelle: 'Revenus nets / an',
    comparer: (a, b) => parNombre('revenusNetsAn')(b, a),
  },
];

export function trier(simulations, code) {
  const tri = TRIS.find((t) => t.code === code) ?? TRIS[0];
  return simulations.toSorted(tri.comparer);
}
