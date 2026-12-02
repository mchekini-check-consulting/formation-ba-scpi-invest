import { entierStrictementPositif } from '../demandes/service.js';
import { normaliserIban } from '../reception/decision-service.js';

// Règles de saisie de l'écran « Programmer un versement » (US-17, SCPI-265), refaites ici
// sans se fier à l'écran (frontend/src/versements/versement.js applique les mêmes) :
//   - règle 3 : parcours « première souscription » ou « déjà porteur de parts » ;
//   - règle 4 : investissement initial obligatoire en première souscription (Q14) ;
//   - règle 7 : nombre ENTIER de parts par échéance, au moins 1 ;
//   - règle 8 : intervalle de 1 à 12 mois ;
//   - règle 9 : premier prélèvement au plus tôt dans 7 jours (date de Paris) ;
//   - règle 10 : IBAN valide, mandat SEPA accepté ;
//   - règle 12 : échéancier (3 premières échéances, total sur 12 mois).

export const PARCOURS = ['premiere_souscription', 'deja_porteur'] as const;
export type Parcours = (typeof PARCOURS)[number];

export const DELAI_PREMIER_PRELEVEMENT = 7; // jours
export const INTERVALLE_MIN = 1;
export const INTERVALLE_MAX = 12;
export const ECHEANCES_AFFICHEES = 3;

export const PARTS_INVALIDES = 'Saisissez un nombre entier de parts supérieur à 0.';
export const INTERVALLE_INVALIDE = 'Choisissez un intervalle entre 1 et 12 mois.';
export const IBAN_INVALIDE = 'IBAN invalide';
export const MANDAT_NON_ACCEPTE = 'Vous devez accepter le mandat de prélèvement SEPA.';
export const PARCOURS_INVALIDE =
  'Indiquez si c’est une première souscription ou si vous détenez déjà des parts.';
export const VERSEMENT_NON_DISPONIBLE = 'Versements programmés non disponibles pour cette SCPI.';

// « 2026-11-17 » : date du jour à Paris
export function aujourdhuiParis(maintenant: Date): string {
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(maintenant);
}

const versIso = (annee: number, mois: number, jour: number) =>
  new Date(Date.UTC(annee, mois, jour)).toISOString().slice(0, 10);

export function ajouterJours(iso: string, jours: number): string {
  const [a, m, j] = iso.split('-').map(Number);
  return versIso(a, m - 1, j + jours);
}

// Même jour du mois, n mois plus tard ; ramené au dernier jour d'un mois plus court
// (31/01 + 1 mois -> 28/02 ; l'échéance suivante revient au 31/03)
export function ajouterMois(iso: string, mois: number): string {
  const [a, m, j] = iso.split('-').map(Number);
  const dernierJour = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate();
  return versIso(a, m - 1 + mois, Math.min(j, dernierJour));
}

export const datePremierPrelevementMin = (maintenant: Date) =>
  ajouterJours(aujourdhuiParis(maintenant), DELAI_PREMIER_PRELEVEMENT);

export const messageDate = (min: string) =>
  `Choisissez une date de premier prélèvement à partir du ${min.split('-').reverse().join('/')}.`;

// Échéance n° k (0 = premier prélèvement)
export const echeance = (premier: string, intervalle: number, k: number) =>
  ajouterMois(premier, k * intervalle);

// US-18 (SCPI-266), règles 3 et 5 : après un prélèvement (effectué ou rejeté), la prochaine
// échéance avance d'un intervalle. Toujours recalculée depuis le premier prélèvement, comme
// l'échéancier annoncé (US-17) : 31/01 -> 28/02 -> 31/03, et non 28/03.
export function echeanceSuivante(premier: string, intervalle: number, prochaine: string) {
  let k = 0;
  while (echeance(premier, intervalle, k) <= prochaine) k += 1;
  return echeance(premier, intervalle, k);
}

// Règle 12 : 3 premières échéances, nombre d'échéances et total sur 12 mois à partir du
// premier prélèvement (1 mois : 12 échéances ; 3 mois : 4 ; 5 mois : 3 ; 12 mois : 1)
export function echeancier(premier: string, intervalle: number, montant: number) {
  const nombre = Math.ceil(12 / intervalle);
  return {
    echeances: Array.from({ length: ECHEANCES_AFFICHEES }, (_, k) =>
      echeance(premier, intervalle, k),
    ),
    nombreSur12Mois: nombre,
    totalSur12Mois: Math.round(nombre * montant * 100) / 100,
  };
}

export type Saisie = {
  scpiId: number;
  parcours: Parcours;
  partsInitiales: number | null; // première souscription seulement
  nombreParts: number;
  intervalleMois: number;
  datePremierPrelevement: string;
  iban: string;
};

type Champ =
  | 'scpiId'
  | 'parcours'
  | 'partsInitiales'
  | 'nombreParts'
  | 'intervalleMois'
  | 'datePremierPrelevement'
  | 'iban'
  | 'mandat';
export type Erreurs = Partial<Record<Champ, string>>;

function intervalle(valeur: unknown): number | null {
  const n = entierStrictementPositif(valeur, INTERVALLE_MAX);
  return n !== null && n >= INTERVALLE_MIN ? n : null;
}

function dateIso(valeur: unknown): string | null {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return null;
  // 2026-02-30 n'existe pas : la date relue doit être la même
  const [a, m, j] = valeur.split('-').map(Number);
  return versIso(a, m - 1, j) === valeur ? valeur : null;
}

// Contrôle de la saisie : valeurs nettoyées, ou un message par champ en erreur
export function verifier(
  brut: Record<string, unknown>,
  maintenant: Date,
): { saisie: Saisie } | { erreurs: Erreurs } {
  const erreurs: Erreurs = {};
  const scpiId = entierStrictementPositif(brut.scpiId);
  if (scpiId === null) erreurs.scpiId = VERSEMENT_NON_DISPONIBLE;

  const parcours = PARCOURS.find((p) => p === brut.parcours) ?? null;
  if (parcours === null) erreurs.parcours = PARCOURS_INVALIDE;

  let partsInitiales: number | null = null;
  if (parcours === 'premiere_souscription') {
    partsInitiales = entierStrictementPositif(brut.partsInitiales);
    if (partsInitiales === null) erreurs.partsInitiales = PARTS_INVALIDES;
  }

  const nombreParts = entierStrictementPositif(brut.nombreParts);
  if (nombreParts === null) erreurs.nombreParts = PARTS_INVALIDES;

  const intervalleMois = intervalle(brut.intervalleMois);
  if (intervalleMois === null) erreurs.intervalleMois = INTERVALLE_INVALIDE;

  const min = datePremierPrelevementMin(maintenant);
  const date = dateIso(brut.datePremierPrelevement);
  if (date === null || date < min) erreurs.datePremierPrelevement = messageDate(min);

  const iban = normaliserIban(brut.iban);
  if (iban === null) erreurs.iban = IBAN_INVALIDE;

  if (brut.mandatAccepte !== true) erreurs.mandat = MANDAT_NON_ACCEPTE;

  if (
    Object.keys(erreurs).length > 0 ||
    scpiId === null ||
    parcours === null ||
    nombreParts === null ||
    intervalleMois === null ||
    date === null ||
    iban === null
  ) {
    return { erreurs };
  }
  return {
    saisie: {
      scpiId,
      parcours,
      partsInitiales,
      nombreParts,
      intervalleMois,
      datePremierPrelevement: date,
      iban,
    },
  };
}
