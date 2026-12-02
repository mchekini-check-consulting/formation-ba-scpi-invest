import type { Logger } from 'pino';
import { logger } from '../logging/logger.js';

// US-18 (SCPI-266) : mouvements sur le compte de l'investisseur, publiés par la SCPI simulée
// (societe-gestion) sur banque.mouvement.v1 et affichés dans l'écran « Ma banque »
// (panneau « Prélèvements et revenus reçus ») :
//   - DEBIT / PRELEVEMENT : prélèvement de versement programmé, EFFECTUE ou REJETE (motif) ;
//   - CREDIT / REVENUS : revenus versés par la SCPI (EFFECTUE).
// Format validé par le BA le 02/12/2026 : idMessage, sens, nature, statut, emetteur, montant,
// date (AAAA-MM-JJ), libelle, motif (facultatif).
// - Message illisible ou champ obligatoire absent : ignoré, avec un log warn (la banque n'a
//   pas de topic d'erreur : elle n'est qu'un outil de test).
// - Topic relu depuis le début à chaque démarrage : un idMessage déjà gardé est ignoré.
// Logs : nature, statut et résultat seulement (jamais le libellé, le motif ni le montant).

export const SENS = ['DEBIT', 'CREDIT'] as const;
export const NATURES = ['PRELEVEMENT', 'REVENUS'] as const;
export const STATUTS = ['EFFECTUE', 'REJETE'] as const;

export type Mouvement = {
  idMessage: string;
  sens: (typeof SENS)[number];
  nature: (typeof NATURES)[number];
  statut: (typeof STATUTS)[number];
  emetteur: string;
  montant: number;
  date: string; // AAAA-MM-JJ
  libelle: string;
  motif: string | null;
};

export type MouvementRecu = Mouvement & { recuLe: string }; // ISO 8601

export type DepotMouvements = {
  // false : idMessage déjà gardé (rien n'est écrit)
  enregistrer(mouvement: Mouvement): Promise<boolean>;
  // Les plus récents d'abord
  liste(): Promise<MouvementRecu[]>;
  // Remise à zéro des données de test : tous les mouvements, renvoie leur nombre
  vider(): Promise<number>;
};

export type ResultatReception = 'enregistre' | 'doublon' | 'ignore';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const texte = (valeur: unknown): valeur is string =>
  typeof valeur === 'string' && valeur.trim() !== '';
const parmi = <T extends string>(liste: readonly T[], valeur: unknown): valeur is T =>
  liste.includes(valeur as T);

function lireJson(valeur: string | null): Record<string, unknown> | null {
  try {
    const json: unknown = JSON.parse(valeur ?? '');
    return json !== null && typeof json === 'object' && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// Valeur Kafka -> mouvement, ou null si illisible ou incomplet
export function lireMouvement(valeur: string | null): Mouvement | null {
  const json = lireJson(valeur);
  if (!json) return null;
  const { idMessage, sens, nature, statut, emetteur, montant, date, libelle, motif } = json;
  if (!texte(idMessage) || !texte(emetteur) || !texte(libelle)) return null;
  if (!parmi(SENS, sens) || !parmi(NATURES, nature) || !parmi(STATUTS, statut)) return null;
  if (typeof montant !== 'number' || !Number.isFinite(montant) || !(montant > 0)) return null;
  if (typeof date !== 'string' || !DATE.test(date)) return null;
  return {
    idMessage,
    sens,
    nature,
    statut,
    emetteur: emetteur.trim(),
    montant,
    date,
    libelle: libelle.trim(),
    motif: texte(motif) ? motif.trim() : null,
  };
}

export function creerServiceMouvements(depot: DepotMouvements, log: Logger = logger) {
  const tracer = (
    level: 'info' | 'warn',
    msg: string,
    resultat: ResultatReception,
    champs: Record<string, unknown> = {},
  ) =>
    log[level](
      { layer: 'service', method: 'MouvementsService.recevoir', resultat, ...champs },
      msg,
    );

  return {
    async recevoir(valeur: string | null): Promise<ResultatReception> {
      const mouvement = lireMouvement(valeur);
      if (!mouvement) {
        tracer('warn', 'Mouvement illisible ou incomplet : ignoré', 'ignore');
        return 'ignore';
      }
      const champs = { nature: mouvement.nature, statut: mouvement.statut };
      if (!(await depot.enregistrer(mouvement))) {
        tracer('info', 'Mouvement déjà reçu : ignoré', 'doublon', champs);
        return 'doublon';
      }
      tracer('info', 'Mouvement reçu sur le compte', 'enregistre', champs);
      return 'enregistre';
    },
    liste: () => depot.liste(),
    vider: () => depot.vider(),
  };
}

export type ServiceMouvements = ReturnType<typeof creerServiceMouvements>;
