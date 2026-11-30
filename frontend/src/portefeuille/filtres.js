// US-24 « Filtrer mon portefeuille » (SCPI-271) : règles du panneau « Filtres ».
//   règle 2 : des filtres différents se cumulent (ET), plusieurs valeurs d'un même filtre
//     s'additionnent (OU) ; « Encours uniquement » ne retient que les investissements actifs ;
//   règle 3 : les chiffres de chaque SCPI sont recalculés sur les seuls dossiers retenus ;
//   règle 4 : pays, secteur et localisation retiennent un dossier dès que sa SCPI y est
//     exposée, même partiellement ;
//   règle 5 : la période d'affichage des revenus ne retire aucun dossier ;
//   règle 6 : nombre de filtres actifs.
// Mêmes règles que les filtres du Catalogue (US-10a, US-10b, US-10c, choix du BA) :
//   - pays et secteur : mode « Au moins un » (OU), « Tous » (ET) ou « Uniquement » (les pays
//     ou secteurs principaux de la SCPI, ceux de plus de 25 %, sont tous parmi les cases
//     cochées ; les minoritaires sont ignorés) ;
//   - montant : curseur min/max (bornes issues de mes dossiers, incluses), en plus des
//     tranches de la story ;
//   - une pastille par valeur choisie (le bouton « Filtres » en donne le nombre), phrase
//     « Votre recherche » ;
//   - filtres gardés tant que l'investisseur ne quitte pas l'application (effacés à la
//     déconnexion).
import { MODES, MODE_PAR_DEFAUT, formaterValeur } from '../catalogue/filtres.js';
import { STATUTS, TYPES } from '../investir/demande.js';

const CLE = 'scpi-invest.portefeuille.filtres';
// En mode « Uniquement », un pays ou un secteur de 25 % ou moins n'est pas considéré
// (même seuil que le Catalogue, backend/src/catalogue/filtres.ts)
export const SEUIL_PRINCIPAL = 25;

export const AUCUN_RESULTAT = 'Aucun investissement ne correspond à vos filtres.';

export const LISTE_STATUTS = Object.entries(STATUTS).map(([id, libelle]) => ({ id, libelle }));
export const LISTE_TYPES = TYPES.map(({ id, libelle }) => ({ id, libelle }));
export const LISTE_MODES = [
  { id: 'ponctuel', libelle: 'Souscription ponctuelle' },
  { id: 'programme', libelle: 'Versement programmé' },
];
export const PERIODES_REVENUS = [
  { id: '3_mois', libelle: '3 mois' },
  { id: '12_mois', libelle: '12 mois' },
  { id: 'annee_civile', libelle: 'Année civile' },
  { id: 'depuis_debut', libelle: 'Depuis le début' },
];
export const CHOIX_JOUISSANCE = [
  { id: 'toutes', libelle: 'Toutes' },
  { id: 'en_jouissance', libelle: 'En jouissance' },
  { id: 'pas_encore', libelle: 'Pas encore en jouissance' },
];
export const CHOIX_LOCALISATION = [
  { id: 'toutes', libelle: 'Toutes' },
  { id: 'france', libelle: 'France' },
  { id: 'etranger', libelle: 'Étranger' },
];
export const TRANCHES = [
  { id: 'moins_1000', libelle: '< 1 000 €', min: 0, max: 1000 },
  { id: '1000_9999', libelle: '1 000 à 9 999 €', min: 1000, max: 10000 },
  { id: '10000_49999', libelle: '10 000 à 49 999 €', min: 10000, max: 50000 },
  { id: 'plus_50000', libelle: '≥ 50 000 €', min: 50000, max: Infinity },
];
export const CHOIX_REVENUS = [
  { id: 'tous', libelle: 'Tous' },
  { id: 'avec', libelle: 'Générant des revenus' },
  { id: 'sans', libelle: 'Ne générant pas de revenus' },
];

export const FILTRES_VIDES = {
  encours: false,
  statuts: [],
  scpis: [],
  gerants: [],
  types: [],
  modes: [],
  du: '',
  au: '',
  periodeRevenus: 'depuis_debut', // US-23 : défaut « Depuis le début » (choix du BA)
  jouissance: 'toutes',
  localisation: 'toutes',
  pays: [],
  modePays: MODE_PAR_DEFAUT,
  secteurs: [],
  modeSecteurs: MODE_PAR_DEFAUT,
  tranches: [],
  montant: { min: null, max: null },
  revenus: 'tous',
};

const FRANCE = 'France';

// Date du jour ou d'une demande, AAAA-MM-JJ à l'heure de Paris
export function jourParis(date) {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(date));
}

// Règle 6 : nombre de filtres actifs, compté comme dans le Catalogue : une pastille par
// valeur choisie (la période de souscription et le curseur de montant comptent pour un)
export function nombreFiltresActifs(filtres) {
  return groupesActifs(filtres, { scpis: [] }).reduce((n, g) => n + g.pastilles.length, 0);
}

// Valeurs proposées par les filtres SCPI, société de gestion, pays et secteur : celles de mes
// dossiers, dans l'ordre alphabétique
export function options(scpis) {
  const trier = (valeurs) => [...new Set(valeurs)].sort((a, b) => a.localeCompare(b, 'fr'));
  return {
    scpis: [...scpis]
      .sort((a, b) => a.scpiNom.localeCompare(b.scpiNom, 'fr'))
      .map((s) => ({ id: s.scpiId, libelle: s.scpiNom })),
    gerants: trier(scpis.map((s) => s.gerant).filter(Boolean)),
    pays: trier(scpis.flatMap((s) => (s.pays ?? []).map((p) => p.pays))),
    secteurs: trier(scpis.flatMap((s) => (s.secteurs ?? []).map((p) => p.secteur))),
    montant: bornesMontant(scpis),
  };
}

// Bornes du curseur de montant : mon plus petit et mon plus gros dossier (US-10b)
function bornesMontant(scpis) {
  const montants = scpis.flatMap((s) => s.dossiers.map((d) => d.montant));
  if (montants.length === 0) return { min: null, max: null };
  return { min: Math.min(...montants), max: Math.max(...montants) };
}

// Pays ou secteur selon le mode choisi (même règle que le Catalogue)
function repartitionRetenue(repartition, nom, valeurs, mode) {
  if (valeurs.length === 0) return true;
  const liste = repartition ?? [];
  const presents = liste.map((e) => e[nom]);
  if (mode === 'tous') return valeurs.every((v) => presents.includes(v));
  if (mode === 'uniquement') {
    const principaux = liste.filter((e) => e.pourcentage > SEUIL_PRINCIPAL).map((e) => e[nom]);
    return principaux.length > 0 && principaux.every((v) => valeurs.includes(v));
  }
  return valeurs.some((v) => presents.includes(v));
}

const exposee = (liste) => (liste ?? []).filter((e) => e.pourcentage > 0);

// La SCPI passe-t-elle les filtres d'exposition et d'identité (règle 4) ?
function scpiRetenue(scpi, f) {
  const pays = exposee(scpi.pays).map((p) => p.pays);
  if (f.scpis.length > 0 && !f.scpis.includes(scpi.scpiId)) return false;
  if (f.gerants.length > 0 && !f.gerants.includes(scpi.gerant)) return false;
  if (f.localisation === 'france' && !pays.includes(FRANCE)) return false;
  if (f.localisation === 'etranger' && !pays.some((p) => p !== FRANCE)) return false;
  if (!repartitionRetenue(scpi.pays, 'pays', f.pays, f.modePays)) return false;
  return repartitionRetenue(scpi.secteurs, 'secteur', f.secteurs, f.modeSecteurs);
}

// En jouissance : investissement actif dont la date de jouissance est passée
const enJouissance = (d, aujourdHui) =>
  d.statut === 'investissement_actif' && d.jouissanceLe !== null && d.jouissanceLe <= aujourdHui;

// Valeur retenue par un filtre à cases : aucune case cochée, ou la valeur est cochée
const parmi = (choisies, valeur) => choisies.length === 0 || choisies.includes(valeur);

function periodeRetenue(d, f) {
  const jour = jourParis(d.demandeLe);
  return (!f.du || jour >= f.du) && (!f.au || jour <= f.au);
}

function jouissanceRetenue(d, f, aujourdHui) {
  if (f.jouissance === 'en_jouissance') return enJouissance(d, aujourdHui);
  // Pas encore en jouissance : demande en cours ou investissement dont la jouissance est à venir
  if (f.jouissance === 'pas_encore') return d.statut !== 'refusee' && !enJouissance(d, aujourdHui);
  return true;
}

function montantRetenu(d, f) {
  const dansTranche =
    f.tranches.length === 0 ||
    TRANCHES.some((t) => f.tranches.includes(t.id) && d.montant >= t.min && d.montant < t.max);
  const { min, max } = f.montant;
  return dansTranche && (min === null || d.montant >= min) && (max === null || d.montant <= max);
}

function revenusRetenus(d, f) {
  const revenu = d.revenuMensuel ?? 0;
  if (f.revenus === 'avec') return revenu > 0;
  if (f.revenus === 'sans') return revenu <= 0;
  return true;
}

// Le dossier passe-t-il tous les filtres (ET entre les filtres) ?
const REGLES_DOSSIER = [
  (d, f) => !f.encours || d.statut === 'investissement_actif',
  (d, f) => parmi(f.statuts, d.statut),
  (d, f) => parmi(f.types, d.type),
  (d, f) => parmi(f.modes, d.mode),
  periodeRetenue,
  jouissanceRetenue,
  montantRetenu,
  revenusRetenus,
];

function dossierRetenu(d, f, aujourdHui) {
  return REGLES_DOSSIER.every((regle) => regle(d, f, aujourdHui));
}

const arrondi = (valeur) => Math.round(valeur * 100) / 100;

// Règles 2 à 4 : SCPI dont au moins un dossier est retenu, chiffres recalculés sur ces
// dossiers (montant, parts et revenus : investissements actifs seulement, comme US-20),
// triées par montant investi décroissant (US-20 règle 2)
export function filtrer(scpis, filtres, aujourdHui = jourParis(new Date())) {
  const retenues = [];
  for (const scpi of scpis) {
    if (!scpiRetenue(scpi, filtres)) continue;
    const dossiers = scpi.dossiers.filter((d) => dossierRetenu(d, filtres, aujourdHui));
    if (dossiers.length === 0) continue;
    const actifs = dossiers.filter((d) => d.statut === 'investissement_actif');
    retenues.push({
      ...scpi,
      dossiers,
      nombreDossiers: dossiers.length,
      montantInvesti: arrondi(actifs.reduce((total, d) => total + d.montant, 0)),
      nombreParts: actifs.reduce((total, d) => total + d.nombreParts, 0),
      revenusMensuels: arrondi(actifs.reduce((total, d) => total + (d.revenuMensuel ?? 0), 0)),
    });
  }
  return retenues.sort(
    (a, b) => b.montantInvesti - a.montantInvesti || a.scpiNom.localeCompare(b.scpiNom, 'fr'),
  );
}

const libelleDe = (liste, id) => liste.find((c) => c.id === id)?.libelle ?? String(id);
const dateCourte = (jour) => jour.split('-').reverse().join('/');
const modeDe = (code) => MODES.find((m) => m.code === code) ?? MODES[0];

function libelleMontant({ min, max }) {
  if (min !== null && max !== null)
    return `Montant : ${formaterValeur(min, '€')} à ${formaterValeur(max, '€')}`;
  if (min !== null) return `Montant : ${formaterValeur(min, '€')} minimum`;
  return `Montant : ${formaterValeur(max, '€')} maximum`;
}

// Filtres actifs regroupés par critère, dans l'ordre du panneau (comme le Catalogue,
// US-10c) : un groupe par filtre à choix multiple (titre, nom court, mode, une pastille par
// valeur), une pastille seule pour les autres ; chaque pastille sait se retirer
export function groupesActifs(filtres, choix) {
  const groupes = [];
  const seul = (id, libelle, valeurs) =>
    groupes.push({ id, pastilles: [{ id, libelle, retirer: (f) => ({ ...f, ...valeurs }) }] });
  const multiple = (cle, titre, libelle, { court = titre, mode } = {}) => {
    if (filtres[cle].length === 0) return;
    groupes.push({
      id: cle,
      titre,
      court,
      mode: modeDe(mode ? filtres[mode] : MODE_PAR_DEFAUT),
      pastilles: filtres[cle].map((v) => ({
        id: `${cle}:${v}`,
        libelle: libelle(v),
        retirer: (f) => ({ ...f, [cle]: f[cle].filter((x) => x !== v) }),
      })),
    });
  };
  const unique = (cle, liste) => {
    if (filtres[cle] !== FILTRES_VIDES[cle])
      seul(cle, libelleDe(liste, filtres[cle]), { [cle]: FILTRES_VIDES[cle] });
  };
  const memeLibelle = (v) => v;

  if (filtres.encours) seul('encours', 'Encours uniquement', { encours: false });
  multiple('statuts', 'Statut', (v) => libelleDe(LISTE_STATUTS, v));
  multiple('scpis', 'SCPI', (v) => libelleDe(choix.scpis, v));
  multiple('gerants', 'Société de gestion', memeLibelle, { court: 'Gestion' });
  multiple('types', 'Type', (v) => libelleDe(LISTE_TYPES, v));
  multiple('modes', 'Mode d’investissement', (v) => libelleDe(LISTE_MODES, v), {
    court: 'Mode',
  });
  if (filtres.du || filtres.au) {
    const texte = [
      filtres.du && `du ${dateCourte(filtres.du)}`,
      filtres.au && `au ${dateCourte(filtres.au)}`,
    ].filter(Boolean);
    seul('souscription', `Souscrit ${texte.join(' ')}`, { du: '', au: '' });
  }
  if (filtres.periodeRevenus !== FILTRES_VIDES.periodeRevenus)
    seul('periodeRevenus', `Revenus : ${libelleDe(PERIODES_REVENUS, filtres.periodeRevenus)}`, {
      periodeRevenus: FILTRES_VIDES.periodeRevenus,
    });
  unique('jouissance', CHOIX_JOUISSANCE);
  unique('localisation', CHOIX_LOCALISATION);
  multiple('pays', 'Pays', memeLibelle, { mode: 'modePays' });
  multiple('secteurs', 'Secteur', memeLibelle, { mode: 'modeSecteurs' });
  multiple('tranches', 'Tranche de montant', (v) => libelleDe(TRANCHES, v), {
    court: 'Tranche',
  });
  if (filtres.montant.min !== null || filtres.montant.max !== null)
    seul('montant', libelleMontant(filtres.montant), { montant: { min: null, max: null } });
  unique('revenus', CHOIX_REVENUS);
  return groupes;
}

// Phrase « Votre recherche » (comme le Catalogue) : une partie par critère actif (reliées
// par ET à l'écran) ; chaque partie est une suite de morceaux : du texte, ou
// { liaison: 'ou' | 'et' } entre les valeurs d'un même critère
export function phraseRecherche(filtres, choix) {
  return groupesActifs(filtres, choix).map(({ titre, mode, pastilles: liste }) => {
    if (!titre) return [liste[0].libelle];
    const valeurs = liste.map((p) => p.libelle);
    const prefixe = mode.code === 'uniquement' ? 'uniquement ' : '';
    const morceaux = [`${titre} : ${prefixe}${valeurs[0]}`];
    valeurs.slice(1).forEach((valeur, i) => {
      if (i < valeurs.length - 2) morceaux.push(`, ${valeur}`);
      else morceaux.push(' ', { liaison: mode.liaison }, ` ${valeur}`);
    });
    if (mode.code === 'tous' && valeurs.length > 1) morceaux.push(' (tous)');
    return morceaux;
  });
}

// Filtres gardés le temps de la session du navigateur, comme le Catalogue (US-10a :
// « les filtres restent actifs tant que l'utilisateur ne quitte pas l'application »)
function valides(filtres) {
  return Object.entries(FILTRES_VIDES).every(([cle, vide]) => {
    const valeur = filtres[cle];
    if (Array.isArray(vide)) return Array.isArray(valeur);
    if (typeof vide === 'object') return Boolean(valeur) && 'min' in valeur && 'max' in valeur;
    return typeof valeur === typeof vide;
  });
}

export function relireFiltres() {
  try {
    const lus = JSON.parse(sessionStorage.getItem(CLE));
    const filtres = lus && typeof lus === 'object' ? { ...FILTRES_VIDES, ...lus } : null;
    return filtres && valides(filtres) ? filtres : FILTRES_VIDES;
  } catch {
    return FILTRES_VIDES;
  }
}

export function memoriserFiltres(filtres) {
  try {
    sessionStorage.setItem(CLE, JSON.stringify(filtres));
  } catch {
    // stockage indisponible (navigation privée) : filtres gardés jusqu'au rechargement
  }
}

export function oublierFiltres() {
  try {
    sessionStorage.removeItem(CLE);
  } catch {
    // stockage indisponible : rien à effacer
  }
}
