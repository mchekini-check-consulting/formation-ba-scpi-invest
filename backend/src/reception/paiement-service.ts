import type { Logger } from 'pino';
import { dlq } from '../kafka/config.js';
import type { MessageLu } from '../kafka/lecteur.js';
import type { CanalKafka } from '../kafka/producteur.js';
import { businessLog, logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { lireJson } from './accuse-service.js';
import { normaliserReference } from './decision-service.js';

// US-15 (SCPI-263) : la SCPI partenaire a reçu le virement de l'investisseur. Message lu sur
// scpi.souscription.paiement.v1 (contrat C3 : idMessage, idDossier, referenceVirement,
// montant, datePaiement, dateJouissance ; dates AAAA-MM-JJ).
// - RG1 : le dossier est retrouvé par sa référence de virement (fixée par la SCPI à
//   l'acceptation, US-14).
// - RG2 : dossier « Acceptée, en attente de paiement » -> « Paiement reçu, investissement
//   actif », date de paiement et date d'entrée en jouissance enregistrées.
// - RG4, règles communes C3 : idMessage déjà traité -> ignoré ; champ obligatoire absent,
//   référence inconnue ou dossier à un autre statut -> rien n'est modifié, message publié
//   sur <topic>.dlq avec le motif.
// - Mail (RG3) : hors de cette fonctionnalité (pas encore de serveur d'envoi), comme US-14.
// Logs : référence et résultat seulement (le message ne contient aucune donnée personnelle).

export type Paiement = {
  idMessage: string;
  reference: string;
  datePaiement: string; // AAAA-MM-JJ
  dateJouissance: string; // AAAA-MM-JJ
};

export type ResultatPaiement = 'paye' | 'doublon' | 'reference_inconnue' | 'statut_incompatible';

export type DepotPaiement = {
  // Dans une transaction : référence inconnue, idMessage déjà traité ou dossier pas « en
  // attente de paiement » -> rien n'est écrit ; sinon idMessage retenu et paiement enregistré.
  enregistrer(paiement: Paiement, topic: string): Promise<ResultatPaiement>;
};

export type ResultatTraitement = 'traite' | 'doublon' | 'rejete';

export const MOTIFS = {
  illisible: 'Message illisible : objet JSON attendu',
  idMessage: 'Champ obligatoire absent ou vide : idMessage',
  reference:
    'Champ obligatoire absent ou invalide : referenceVirement ' +
    '(format SIP-<code SCPI>-<AAAAMMJJ>-<6 caractères>)',
  datePaiement: 'Champ obligatoire absent ou invalide : datePaiement (date AAAA-MM-JJ)',
  dateJouissance: 'Champ obligatoire absent ou invalide : dateJouissance (date AAAA-MM-JJ)',
  jouissanceAvantPaiement: 'dateJouissance antérieure à datePaiement',
  referenceInconnue: 'Référence de virement inconnue',
  statutIncompatible:
    'Statut du dossier incompatible : le dossier n’est pas « Acceptée, en attente de paiement »',
} as const;

// Date calendaire AAAA-MM-JJ qui existe (pas de 31/02)
export function lireDate(valeur: unknown): string | null {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return null;
  const date = new Date(`${valeur}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(valeur) ? valeur : null;
}

// Message C3 -> paiement, ou motif du rejet (premier champ en défaut)
export function lirePaiement(
  json: Record<string, unknown> | null,
): { paiement: Paiement } | { motif: string } {
  if (!json) return { motif: MOTIFS.illisible };
  const { idMessage, referenceVirement, datePaiement, dateJouissance } = json;
  if (typeof idMessage !== 'string' || idMessage.trim() === '') {
    return { motif: MOTIFS.idMessage };
  }
  const reference = normaliserReference(referenceVirement);
  if (!reference) return { motif: MOTIFS.reference };
  const paye = lireDate(datePaiement);
  if (!paye) return { motif: MOTIFS.datePaiement };
  const jouissance = lireDate(dateJouissance);
  if (!jouissance) return { motif: MOTIFS.dateJouissance };
  if (jouissance < paye) return { motif: MOTIFS.jouissanceAvantPaiement };
  return { paiement: { idMessage, reference, datePaiement: paye, dateJouissance: jouissance } };
}

const MOTIF_REJET: Partial<Record<ResultatPaiement, string>> = {
  reference_inconnue: MOTIFS.referenceInconnue,
  statut_incompatible: MOTIFS.statutIncompatible,
};

export function creerPaiementService(
  depot: DepotPaiement,
  canal: Pick<CanalKafka, 'publier'>,
  log: Logger = logger,
) {
  const tracer = (level: 'info' | 'warn', msg: string, champs: Record<string, unknown>) =>
    businessLog(log, level, 'service', 'PaiementService', 'traiter', msg, champs);

  // Règle C3 : message invalide publié sur le topic d'erreur, avec le motif et le message
  // tel que reçu. Kafka indisponible : l'erreur remonte, le message sera relu.
  async function rejeter(message: MessageLu, json: Record<string, unknown> | null, motif: string) {
    await canal.publier(dlq(message.topic), message.cle ?? 'inconnu', {
      motif,
      topic: message.topic,
      rejeteLe: new Date().toISOString(),
      message: json ?? message.valeur,
    });
    tracer('warn', `Paiement rejeté : ${motif}`, { resultat: 'rejete', motif });
    return 'rejete' as const;
  }

  async function traiter(message: MessageLu): Promise<ResultatTraitement> {
    const json = lireJson(message.valeur);
    const lu = lirePaiement(json);
    if ('motif' in lu) return rejeter(message, json, lu.motif);

    const resultat = await depot.enregistrer(lu.paiement, message.topic);
    const motifRejet = MOTIF_REJET[resultat];
    if (motifRejet) return rejeter(message, json, motifRejet);
    const champs = { resultat, reference: lu.paiement.reference };
    if (resultat === 'doublon') {
      tracer('info', 'Paiement déjà traité, ignoré', champs);
      return 'doublon';
    }
    tracer('info', 'Paiement : dossier passé à « Paiement reçu, investissement actif »', champs);
    return 'traite';
  }

  return loggable('PaiementService', { traiter }, log);
}

export type PaiementService = ReturnType<typeof creerPaiementService>;
