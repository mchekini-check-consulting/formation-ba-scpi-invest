// Règles de l'écran « Programmer un versement » (US-17, SCPI-265), refaites par le backend
// (backend/src/versements/regles.ts) : l'écran ne fait que guider la saisie.
import { chiffresSeulement } from '../investir/demande.js';
import { formaterEuros } from '../utils/format.js';

export { chiffresSeulement };

export const PARCOURS = [
  { id: 'premiere_souscription', libelle: 'Première souscription dans cette SCPI' },
  { id: 'deja_porteur', libelle: 'Je détiens déjà des parts de cette SCPI' },
];

export const PARTS_INVALIDES = 'Saisissez un nombre entier de parts supérieur à 0.';
export const INTERVALLE_INVALIDE = 'Choisissez un intervalle entre 1 et 12 mois.';
export const IBAN_INVALIDE = 'IBAN invalide';
export const MANDAT_NON_ACCEPTE = 'Vous devez accepter le mandat de prélèvement SEPA.';
export const VERSEMENT_NON_DISPONIBLE = 'Versements programmés non disponibles pour cette SCPI.';
export const PRIX_INCONNU =
  'Le prix de part de cette SCPI n’est pas connu : le versement ne peut pas être programmé.';
export const SCPI_A_CHOISIR = 'Choisissez une SCPI.';
export const CONFIRMATION = 'Votre versement programmé est actif.';
export const KYC_NON_VALIDE =
  'Votre KYC doit être validé avant de pouvoir investir. Complétez-le pour programmer un versement.';

export const INTERVALLE_PAR_DEFAUT = '1';

// Règle 3 : parcours présélectionné selon la détention de la SCPI choisie
export const parcoursInitial = (scpi) =>
  scpi?.detientDesParts ? 'deja_porteur' : 'premiere_souscription';

// « 2026-12-05 » -> « 05/12/2026 »
export const formaterDate = (iso) => iso.split('-').reverse().join('/');

// « tous les mois », « tous les 3 mois »
export const libelleIntervalle = (mois) =>
  Number(mois) === 1 ? 'tous les mois' : `tous les ${mois} mois`;

// « 1 part », « 3 parts »
export const libelleParts = (n) => `${n} part${Number(n) > 1 ? 's' : ''}`;

const versIso = (annee, mois, jour) =>
  new Date(Date.UTC(annee, mois, jour)).toISOString().slice(0, 10);

// Même jour du mois, n mois plus tard ; ramené au dernier jour d'un mois plus court
export function ajouterMois(iso, mois) {
  const [a, m, j] = iso.split('-').map(Number);
  const dernierJour = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate();
  return versIso(a, m - 1 + mois, Math.min(j, dernierJour));
}

// Règle 12 : 3 premières échéances, total sur 12 mois à partir du premier prélèvement
export function echeancier(premier, intervalle, montant) {
  const nombre = Math.ceil(12 / intervalle);
  return {
    echeances: [0, 1, 2].map((k) => ajouterMois(premier, k * intervalle)),
    nombreSur12Mois: nombre,
    totalSur12Mois: Math.round(nombre * montant * 100) / 100,
  };
}

// IBAN : pays, clé, 11 à 30 caractères ; clé contrôlée (modulo 97)
export function ibanValide(saisie) {
  const iban = String(saisie).replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const chiffres = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) =>
    String(l.charCodeAt(0) - 55),
  );
  let reste = 0;
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97;
  return reste === 1;
}

// « FR76 3000 6000 0112 3456 7890 189 » : groupes de 4 pendant la saisie
export const formaterIban = (saisie) =>
  saisie
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 34)
    .replace(/(.{4})(?=.)/g, '$1 ');

export const minimumParts = (scpi) =>
  scpi.minimum && scpi.prixPart ? Math.ceil(scpi.minimum / scpi.prixPart) : null;

export const messageMinimum = (scpi) =>
  `Le minimum à investir pour cette SCPI est de ${formaterEuros(scpi.minimum)}, soit ${minimumParts(scpi)} parts.`;

const arrondi = (montant) => Math.round(montant * 100) / 100;

// Contrôle et calcul pendant la saisie. saisie : { parcours, partsInitiales, nombreParts,
// intervalle, date, iban, mandat } (textes du formulaire) ; scpi : une SCPI du contexte
// (null si aucune choisie) ; dateMin : premier prélèvement au plus tôt (règle 9).
//   erreurs : message par champ (vide : le versement peut être validé)
//   montant, montantInitial, echeancier (null tant que la saisie ne permet pas le calcul)
export function evaluer(saisie, scpi, dateMin) {
  const erreurs = {};
  if (!scpi) erreurs.scpi = SCPI_A_CHOISIR;
  else if (!scpi.versementProgramme) erreurs.scpi = VERSEMENT_NON_DISPONIBLE;
  else if (!scpi.prixPart) erreurs.scpi = PRIX_INCONNU;
  const prix = scpi?.prixPart ?? 0;

  const parts = Number(saisie.nombreParts || 0);
  if (parts <= 0) erreurs.nombreParts = PARTS_INVALIDES;

  let montantInitial = null;
  if (saisie.parcours === 'premiere_souscription') {
    const initiales = Number(saisie.partsInitiales || 0);
    montantInitial = arrondi(initiales * prix);
    if (initiales <= 0) erreurs.partsInitiales = PARTS_INVALIDES;
    else if (scpi?.minimum && prix && montantInitial < scpi.minimum) {
      erreurs.partsInitiales = messageMinimum(scpi);
    }
  }

  const intervalle = Number(saisie.intervalle || 0);
  if (!(intervalle >= 1 && intervalle <= 12)) erreurs.intervalle = INTERVALLE_INVALIDE;

  if (!saisie.date || saisie.date < dateMin) {
    erreurs.date = `Choisissez une date de premier prélèvement à partir du ${formaterDate(dateMin)}.`;
  }
  if (!ibanValide(saisie.iban)) erreurs.iban = IBAN_INVALIDE;
  if (!saisie.mandat) erreurs.mandat = MANDAT_NON_ACCEPTE;

  const montant = arrondi(parts * prix);
  const calculable = prix > 0 && parts > 0 && !erreurs.intervalle && !erreurs.date;
  return {
    erreurs,
    valide: Object.keys(erreurs).length === 0,
    montant,
    montantInitial,
    echeancier: calculable ? echeancier(saisie.date, intervalle, montant) : null,
  };
}

// Corps de POST /versements
export const demande = (scpi, saisie) => ({
  scpiId: scpi.id,
  parcours: saisie.parcours,
  partsInitiales:
    saisie.parcours === 'premiere_souscription' ? Number(saisie.partsInitiales) : null,
  nombreParts: Number(saisie.nombreParts),
  intervalleMois: Number(saisie.intervalle),
  datePremierPrelevement: saisie.date,
  iban: saisie.iban.replace(/\s+/g, ''),
  mandatAccepte: saisie.mandat === true,
});
