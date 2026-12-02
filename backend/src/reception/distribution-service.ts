import type { Logger } from 'pino';
import { dlq } from '../kafka/config.js';
import type { MessageLu } from '../kafka/lecteur.js';
import type { CanalKafka } from '../kafka/producteur.js';
import { businessLog, logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { lireJson } from './accuse-service.js';
import { normaliserReference } from './decision-service.js';
import { lireDate } from './paiement-service.js';
import { normaliserReferencePrelevement } from './prelevement-service.js';

// US-18 (SCPI-266) : revenus versés par la SCPI partenaire pour un placement. Message lu sur
// scpi.revenus.distribution.v1 (format proposé par l'équipe, validé par le BA le 02/12/2026) :
//   idMessage, referencePaiement (référence de virement SIP-… d'un dossier ponctuel, ou de
//   prélèvement PRL-… d'un dossier issu d'un versement programmé), codeSCPI, periodeDebut et
//   periodeFin (AAAA-MM, période inclusive), montantParPart (pour la période), nombreParts,
//   moisEnJouissance, montant, dateVersement (AAAA-MM-JJ).
// - Calcul de la SCPI, vérifié au centime : montant = nombreParts × montantParPart ×
//   moisEnJouissance ÷ nombre de mois de la période (prorata des mois en jouissance).
// - Le placement doit être actif, pas en nue-propriété (aucun revenu), avec le même nombre
//   de parts ; une seule fois par période.
// - Règles communes C3 : idMessage déjà traité -> ignoré ; message invalide, placement
//   inconnu ou refusé -> rien n'est enregistré, message publié sur <topic>.dlq avec le motif.
// Logs : référence et résultat seulement.

export type Distribution = {
  idMessage: string;
  reference: string;
  periodeDebut: string; // AAAA-MM
  periodeFin: string; // AAAA-MM
  montantParPart: number;
  nombreParts: number;
  moisEnJouissance: number;
  montant: number;
  dateVersement: string; // AAAA-MM-JJ
};

export type ResultatDistribution =
  | 'verse'
  | 'doublon'
  | 'placement_inconnu'
  | 'statut_incompatible'
  | 'nue_propriete'
  | 'parts_differentes'
  | 'periode_deja_versee';

export type DepotDistribution = {
  // Dans une transaction : un refus n'écrit rien ; sinon idMessage retenu et revenu enregistré
  enregistrer(distribution: Distribution, topic: string): Promise<ResultatDistribution>;
};

export type ResultatTraitement = 'traite' | 'doublon' | 'rejete';

export const MOTIFS = {
  illisible: 'Message illisible : objet JSON attendu',
  idMessage: 'Champ obligatoire absent ou vide : idMessage',
  reference:
    'Champ obligatoire absent ou invalide : referencePaiement ' +
    '(référence de virement SIP-… ou de prélèvement PRL-…)',
  periodeDebut: 'Champ obligatoire absent ou invalide : periodeDebut (mois AAAA-MM)',
  periodeFin: 'Champ obligatoire absent ou invalide : periodeFin (mois AAAA-MM)',
  periodeInversee: 'periodeFin antérieure à periodeDebut',
  montantParPart: 'Champ obligatoire absent ou invalide : montantParPart (nombre supérieur à 0)',
  nombreParts: 'Champ obligatoire absent ou invalide : nombreParts (nombre entier supérieur à 0)',
  moisEnJouissance:
    'Champ obligatoire absent ou invalide : moisEnJouissance (entier entre 1 et le nombre de ' +
    'mois de la période)',
  montant: 'Champ obligatoire absent ou invalide : montant (nombre supérieur à 0)',
  montantIncoherent:
    'montant différent de nombreParts × montantParPart × moisEnJouissance ÷ mois de la période',
  dateVersement: 'Champ obligatoire absent ou invalide : dateVersement (date AAAA-MM-JJ)',
  placementInconnu: 'Placement inconnu : aucun dossier avec cette référence',
  statutIncompatible:
    'Statut du dossier incompatible : le dossier n’est pas « Paiement reçu, investissement actif »',
  nuePropriete: 'Nue-propriété : pas de revenus',
  partsDifferentes: 'nombreParts différent du nombre de parts du dossier',
  periodeDejaVersee: 'Revenus déjà versés pour tout ou partie de cette période',
} as const;

// Mois AAAA-MM qui existe
export function lireMois(valeur: unknown): string | null {
  if (typeof valeur !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(valeur)) return null;
  return valeur;
}

// Nombre de mois d'une période inclusive : 2026-10 -> 2026-12 = 3
export function moisDeLaPeriode(debut: string, fin: string): number {
  const [ad, md] = debut.split('-').map(Number);
  const [af, mf] = fin.split('-').map(Number);
  return (af - ad) * 12 + (mf - md) + 1;
}

const positif = (valeur: unknown): valeur is number =>
  typeof valeur === 'number' && Number.isFinite(valeur) && valeur > 0;
const entierPositif = (valeur: unknown): valeur is number =>
  positif(valeur) && Number.isInteger(valeur);
const centimes = (montant: number) => Math.round(montant * 100);

// Message -> versement de revenus, ou motif du rejet (premier champ en défaut)
export function lireDistribution(
  json: Record<string, unknown> | null,
): { distribution: Distribution } | { motif: string } {
  if (!json) return { motif: MOTIFS.illisible };
  const { idMessage, referencePaiement, montantParPart, nombreParts } = json;
  const { moisEnJouissance, montant, dateVersement } = json;
  if (typeof idMessage !== 'string' || idMessage.trim() === '') {
    return { motif: MOTIFS.idMessage };
  }
  const reference =
    normaliserReference(referencePaiement) ?? normaliserReferencePrelevement(referencePaiement);
  if (!reference) return { motif: MOTIFS.reference };
  const periodeDebut = lireMois(json.periodeDebut);
  if (!periodeDebut) return { motif: MOTIFS.periodeDebut };
  const periodeFin = lireMois(json.periodeFin);
  if (!periodeFin) return { motif: MOTIFS.periodeFin };
  if (periodeFin < periodeDebut) return { motif: MOTIFS.periodeInversee };
  if (!positif(montantParPart)) return { motif: MOTIFS.montantParPart };
  if (!entierPositif(nombreParts)) return { motif: MOTIFS.nombreParts };
  const mois = moisDeLaPeriode(periodeDebut, periodeFin);
  if (!entierPositif(moisEnJouissance) || moisEnJouissance > mois) {
    return { motif: MOTIFS.moisEnJouissance };
  }
  if (!positif(montant)) return { motif: MOTIFS.montant };
  if (centimes((nombreParts * montantParPart * moisEnJouissance) / mois) !== centimes(montant)) {
    return { motif: MOTIFS.montantIncoherent };
  }
  const verse = lireDate(dateVersement);
  if (!verse) return { motif: MOTIFS.dateVersement };
  return {
    distribution: {
      idMessage,
      reference,
      periodeDebut,
      periodeFin,
      montantParPart,
      nombreParts,
      moisEnJouissance,
      montant,
      dateVersement: verse,
    },
  };
}

const MOTIF_REJET: Partial<Record<ResultatDistribution, string>> = {
  placement_inconnu: MOTIFS.placementInconnu,
  statut_incompatible: MOTIFS.statutIncompatible,
  nue_propriete: MOTIFS.nuePropriete,
  parts_differentes: MOTIFS.partsDifferentes,
  periode_deja_versee: MOTIFS.periodeDejaVersee,
};

export function creerDistributionService(
  depot: DepotDistribution,
  canal: Pick<CanalKafka, 'publier'>,
  log: Logger = logger,
) {
  const tracer = (level: 'info' | 'warn', msg: string, champs: Record<string, unknown>) =>
    businessLog(log, level, 'service', 'DistributionService', 'traiter', msg, champs);

  // Règle C3 : message invalide publié sur le topic d'erreur, avec le motif et le message
  // tel que reçu. Kafka indisponible : l'erreur remonte, le message sera relu.
  async function rejeter(message: MessageLu, json: Record<string, unknown> | null, motif: string) {
    await canal.publier(dlq(message.topic), message.cle ?? 'inconnu', {
      motif,
      topic: message.topic,
      rejeteLe: new Date().toISOString(),
      message: json ?? message.valeur,
    });
    tracer('warn', `Revenus rejetés : ${motif}`, { resultat: 'rejete', motif });
    return 'rejete' as const;
  }

  async function traiter(message: MessageLu): Promise<ResultatTraitement> {
    const json = lireJson(message.valeur);
    const lu = lireDistribution(json);
    if ('motif' in lu) return rejeter(message, json, lu.motif);

    const resultat = await depot.enregistrer(lu.distribution, message.topic);
    const motifRejet = MOTIF_REJET[resultat];
    if (motifRejet) return rejeter(message, json, motifRejet);
    const champs = {
      resultat,
      reference: lu.distribution.reference,
      periode: `${lu.distribution.periodeDebut}/${lu.distribution.periodeFin}`,
    };
    if (resultat === 'doublon') {
      tracer('info', 'Revenus déjà traités, ignorés', champs);
      return 'doublon';
    }
    tracer('info', 'Revenus versés enregistrés', champs);
    return 'traite';
  }

  return loggable('DistributionService', { traiter }, log);
}

export type DistributionService = ReturnType<typeof creerDistributionService>;
