import { entierStrictementPositif } from '../demandes/service.js';
import type { LigneSimulationEnregistree } from '../db/schema.js';

// Simulations enregistrées (écran « Mes simulations ») : contrôle de ce que l'écran Simuler
// envoie. La saisie (lignes) est gardée pour rouvrir la simulation ; montant, revenus nets
// par an et durée sont le résultat du moment, affichés dans la liste.

export const NOM_MAX = 80;
export const NOTE_MAX = 200;
export const LIGNES_MAX = 20;
export const DUREE_MIN = 1;
export const DUREE_MAX = 30;
const TYPES = ['pleine-propriete', 'nue-propriete', 'usufruit'] as const;
const COPIE = ' (copie)';

export const NOM_INVALIDE = `Donnez un nom à votre simulation (${NOM_MAX} caractères au plus).`;
export const NOTE_INVALIDE = `La note ne doit pas dépasser ${NOTE_MAX} caractères.`;
export const LIGNES_INVALIDES = 'La simulation ne contient aucune ligne valide à enregistrer.';
export const RESULTAT_INVALIDE = 'Le résultat de la simulation est incomplet.';
export const SIMULATION_INTROUVABLE = 'Simulation introuvable.';

export type SaisieSimulation = {
  nom: string;
  note: string | null;
  lignes: LigneSimulationEnregistree[];
  montant: number;
  revenusNetsAn: number | null;
  duree: number;
};

// Nom saisi, sans espaces autour ; null si vide ou trop long
export function verifierNom(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null;
  const nom = valeur.trim();
  return nom.length > 0 && nom.length <= NOM_MAX ? nom : null;
}

// Note facultative : absente ou vide -> null ; undefined si invalide
export function verifierNote(valeur: unknown): string | null | undefined {
  if (valeur === undefined || valeur === null) return null;
  if (typeof valeur !== 'string') return undefined;
  const note = valeur.trim();
  if (note.length > NOTE_MAX) return undefined;
  return note || null;
}

export function duree(valeur: unknown): number | null {
  const n = entierStrictementPositif(valeur, DUREE_MAX);
  return n !== null && n >= DUREE_MIN ? n : null;
}

function verifierLigne(brute: unknown): LigneSimulationEnregistree | null {
  if (typeof brute !== 'object' || brute === null) return null;
  const l = brute as Record<string, unknown>;
  const scpiId = entierStrictementPositif(l.scpiId, Number.MAX_SAFE_INTEGER);
  const parts = entierStrictementPositif(l.parts);
  const type = TYPES.find((t) => t === l.type);
  const placement = duree(l.duree);
  if (scpiId === null || parts === null || !type || placement === null) return null;
  if (type === 'pleine-propriete') {
    return { scpiId, parts, type, dureeDemembrement: null, duree: placement };
  }
  const demembrement = duree(l.dureeDemembrement);
  return demembrement === null
    ? null
    : { scpiId, parts, type, dureeDemembrement: demembrement, duree: placement };
}

// Lignes de la simulation : toutes valides, au moins une, LIGNES_MAX au plus ; null sinon
export function verifierLignes(valeur: unknown): LigneSimulationEnregistree[] | null {
  if (!Array.isArray(valeur) || valeur.length === 0 || valeur.length > LIGNES_MAX) return null;
  const lignes = valeur.map(verifierLigne);
  return lignes.every((l) => l !== null) ? (lignes as LigneSimulationEnregistree[]) : null;
}

const montantValide = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

// Résultat du moment : montant (obligatoire), revenus nets par an (null : impôt pas encore
// estimé), durée (la plus longue des lignes) ; null si invalide
export function verifierResultat(corps: Record<string, unknown>) {
  const revenus = corps.revenusNetsAn ?? null;
  const horizon = duree(corps.duree);
  if (!montantValide(corps.montant) || horizon === null) return null;
  if (revenus !== null && !montantValide(revenus)) return null;
  return { montant: corps.montant, revenusNetsAn: revenus, duree: horizon };
}

// Corps complet d'un enregistrement (création ou mise à jour) : saisie, ou erreurs par champ
export function verifierSaisie(
  corps: Record<string, unknown>,
): { saisie: SaisieSimulation } | { erreurs: Record<string, string> } {
  const nom = verifierNom(corps.nom);
  const note = verifierNote(corps.note);
  const lignes = verifierLignes(corps.lignes);
  const resultat = verifierResultat(corps);
  const erreurs = {
    ...(nom === null && { nom: NOM_INVALIDE }),
    ...(note === undefined && { note: NOTE_INVALIDE }),
    ...(lignes === null && { lignes: LIGNES_INVALIDES }),
    ...(resultat === null && { resultat: RESULTAT_INVALIDE }),
  };
  if (nom === null || note === undefined || lignes === null || resultat === null) {
    return { erreurs };
  }
  return { saisie: { nom, note, lignes, ...resultat } };
}

// Nom d'une copie : « <nom> (copie) », raccourci pour rester dans NOM_MAX
export const nomDeCopie = (nom: string) =>
  `${nom.slice(0, NOM_MAX - COPIE.length).trimEnd()}${COPIE}`;
