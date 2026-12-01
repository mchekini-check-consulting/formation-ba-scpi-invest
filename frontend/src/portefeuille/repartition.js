// US-22 « Voir la répartition de mon portefeuille » (SCPI-269) : pays et secteurs dans
// lesquels l'argent de l'investisseur est placé, calculés dans l'écran à partir de
// GET /portefeuille/investissements (exposition de chaque SCPI, en %, et montant investi).
//   Règle 1 : de la part la plus forte à la plus faible ; au-delà de 8, les plus petites
//     réunies dans « Autres » (comme la simulation US-09).
//   Règle 2 : investissements actifs seulement : montantInvesti de chaque SCPI (backend
//     US-20, ou recalculé par les filtres US-24) ne compte déjà que ceux-là.
//   Règle 3 : part d'un pays = somme de (montant investi × part du pays dans la SCPI)
//     ÷ montant total investi ; même règle pour les secteurs.
//   Règle 4 : sans investissement actif, aucune part (l'écran affiche « Aucune donnée »).
// Une SCPI active sans répartition connue est exclue du calcul et signalée (comme la
// simulation US-09, règle 12).
// Affichage (choix du BA, maquettes) : pays sur la carte de la fiche SCPI et de la
// simulation, secteurs en camembert.
import { couleurPays, pays } from '../fiche/donnees.js';
import { AUTRES, COULEURS, GRIS, PARTS_MAX } from '../simulation/repartitions.js';

export const AUCUNE_DONNEE = 'Aucune donnée';

const arrondi = (valeur) => Math.round(valeur * 100) / 100;

// Champ du libellé dans l'exposition renvoyée par le backend, et nom affiché
const CHAMPS = {
  pays: { champ: 'pays', nom: (libelle) => pays(libelle).nom },
  secteurs: { champ: 'secteur', nom: (libelle) => libelle },
};

// scpis : SCPI du portefeuille (affichées, filtres appliqués) ; cle : 'pays' ou 'secteurs'
// -> { parts: [{ nom, part (%), montant (€), couleur }], sansRepartition: [noms de SCPI] }
export function repartitionPortefeuille(scpis, cle) {
  const { champ, nom } = CHAMPS[cle];
  const actives = scpis.filter((s) => s.montantInvesti > 0);
  const avec = actives.filter((s) => s[cle]?.length > 0);
  const sansRepartition = actives.filter((s) => !(s[cle]?.length > 0)).map((s) => s.scpiNom);
  const total = avec.reduce((somme, s) => somme + s.montantInvesti, 0);
  if (total === 0) return { parts: [], sansRepartition };

  const sommes = new Map();
  for (const scpi of avec) {
    for (const exposition of scpi[cle]) {
      const n = nom(exposition[champ]);
      sommes.set(n, (sommes.get(n) ?? 0) + (scpi.montantInvesti * exposition.pourcentage) / 100);
    }
  }
  const triees = [...sommes]
    .map(([n, montant]) => ({ nom: n, montant }))
    .sort((a, b) => b.montant - a.montant || a.nom.localeCompare(b.nom, 'fr'));
  // « Autres » du référentiel : toujours réuni avec les plus petites parts, en dernier
  const nommees = triees.filter((p) => p.nom !== AUTRES);
  const reste = [...nommees.slice(PARTS_MAX), ...triees.filter((p) => p.nom === AUTRES)];
  const gardees = nommees.slice(0, PARTS_MAX);
  if (reste.length > 0) {
    gardees.push({ nom: AUTRES, montant: reste.reduce((somme, p) => somme + p.montant, 0) });
  }
  const parts = gardees.map((p, i) => {
    const part = arrondi((p.montant / total) * 100);
    const base = { nom: p.nom, part, montant: arrondi(p.montant) };
    // Pays : carte de la fiche et de la simulation (code ISO, couleur selon la part) ;
    // secteurs : couleurs du camembert de la simulation, « Autres » en gris
    if (cle === 'pays') {
      return {
        ...base,
        iso: p.nom === AUTRES ? null : pays(p.nom).iso,
        couleur: couleurPays(part),
      };
    }
    return { ...base, couleur: p.nom === AUTRES ? GRIS : COULEURS[i] };
  });
  return { parts, sansRepartition };
}

// Maquette H (choix du BA) : échelle des couleurs de la carte, sous la carte (seuils de
// couleurPays, comme la fiche SCPI)
export const ECHELLE_PAYS = [
  { libelle: '25 % et plus', couleur: couleurPays(25) },
  { libelle: '10 à 25 %', couleur: couleurPays(10) },
  { libelle: '5 à 10 %', couleur: couleurPays(5) },
  { libelle: 'moins de 5 %', couleur: couleurPays(0) },
];

const FRANCE = 'France';
const premiere = (parts) => (parts[0] && parts[0].nom !== AUTRES ? parts[0] : null);

// Maquette H (choix du BA) : chiffres clés au-dessus des graphiques.
// scpis : SCPI affichées ; pays, secteurs : résultats de repartitionPortefeuille.
//   investi : montant des investissements actifs (toutes les SCPI affichées) ;
//   premierPays, premierSecteur : part la plus forte ({ nom, part }), null si inconnue ;
//   horsFrance : { part, montant } de tous les pays sauf la France, null sans répartition
export function chiffresCles(scpis, pays, secteurs) {
  const investi = arrondi(scpis.reduce((somme, s) => somme + Math.max(s.montantInvesti, 0), 0));
  const etrangers = pays.parts.filter((p) => p.nom !== FRANCE);
  const horsFrance =
    pays.parts.length === 0
      ? null
      : {
          part: arrondi(etrangers.reduce((somme, p) => somme + p.part, 0)),
          montant: arrondi(etrangers.reduce((somme, p) => somme + p.montant, 0)),
        };
  return {
    investi,
    premierPays: premiere(pays.parts),
    premierSecteur: premiere(secteurs.parts),
    horsFrance,
  };
}
