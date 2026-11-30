import { randomInt } from 'node:crypto';
import type { Logger } from 'pino';
import { dlq } from '../kafka/config.js';
import { idDepuisNumero } from '../demandes/service.js';
import type { MessageLu } from '../kafka/lecteur.js';
import type { CanalKafka } from '../kafka/producteur.js';
import { businessLog, logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { lireJson } from './accuse-service.js';

// US-14 (SCPI-262) : décision de la SCPI partenaire, lue sur scpi.souscription.decision.v1
// (contrat C3 : idMessage, idDossier, decision ACCEPTEE | REFUSEE, iban, bic, codeMotif,
// libelleMotif), pour un dossier « Demande envoyée » ou « Demande reçue » (RG1).
// - RG2 : ACCEPTEE -> « Acceptée, en attente de paiement », IBAN et BIC enregistrés,
//   référence de virement unique SIP-<code SCPI>-<AAAAMMJJ>-<6 caractères>.
// - RG4 : REFUSEE -> « Refusée » avec libelleMotif, ou « Motif non communiqué par la SCPI ».
// - RG6, règles communes C3 : idMessage déjà traité -> ignoré ; champ obligatoire absent,
//   dossier inconnu ou ayant déjà une décision -> rien n'est modifié, message publié sur
//   <topic>.dlq avec le motif.
// - RG7 : l'IBAN, le BIC et le motif n'apparaissent dans aucun log (seuls le numéro du
//   dossier, la décision et le résultat). Mails (RG3, RG5) : hors de cette US.

export const MOTIF_NON_COMMUNIQUE = 'Motif non communiqué par la SCPI';

export type Decision = { idMessage: string; idDossier: number } & (
  { decision: 'ACCEPTEE'; iban: string; bic: string } | { decision: 'REFUSEE'; motif: string }
);

export type ResultatDecision =
  'acceptee' | 'refusee' | 'doublon' | 'dossier_inconnu' | 'deja_decide' | 'code_scpi_inconnu';

export type DepotDecision = {
  // Dans une transaction : dossier inconnu, idMessage déjà traité, dossier qui a déjà une
  // décision ou SCPI sans code (acceptation) -> rien n'est écrit ; sinon idMessage retenu
  // et décision enregistrée. reference(code) : nouvelle référence de virement pour la
  // SCPI de ce code (le dépôt en redemande une si elle est déjà prise).
  enregistrer(
    decision: Decision,
    topic: string,
    reference: (codeScpi: string) => string,
  ): Promise<ResultatDecision>;
};

export type ResultatTraitement = 'traite' | 'doublon' | 'rejete';

export const MOTIFS = {
  illisible: 'Message illisible : objet JSON attendu',
  idMessage: 'Champ obligatoire absent ou vide : idMessage',
  idDossier: 'Champ obligatoire absent ou invalide : idDossier (format BS-<année>-<numéro>)',
  decision: 'Champ obligatoire absent ou invalide : decision (ACCEPTEE ou REFUSEE)',
  iban: 'Champ obligatoire absent ou invalide pour une acceptation : iban',
  bic: 'Champ obligatoire absent ou invalide pour une acceptation : bic',
  dossierInconnu: 'Dossier inconnu',
  dejaDecide: 'Statut du dossier incompatible : une décision a déjà été reçue',
  codeScpi: 'Code de la SCPI introuvable : référence de virement impossible',
} as const;

// IBAN : espaces retirés, majuscules ; pays, clé, puis 11 à 30 caractères, clé contrôlée
// (modulo 97, norme ISO 13616)
export function normaliserIban(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null;
  const iban = valeur.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return null;
  // Lettres converties en nombres : A = 10 … Z = 35 (lecture en base 36)
  const chiffres = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) =>
    String(Number.parseInt(l, 36)),
  );
  let reste = 0;
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97;
  return reste === 1 ? iban : null;
}

// BIC : banque (4 lettres), pays (2 lettres), lieu (2), agence facultative (3)
export function normaliserBic(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null;
  const bic = valeur.trim().toUpperCase();
  return /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic) ? bic : null;
}

// Message C3 -> décision, ou motif du rejet (premier champ en défaut)
export function lireDecision(
  json: Record<string, unknown> | null,
): { decision: Decision } | { motif: string } {
  if (!json) return { motif: MOTIFS.illisible };
  const { idMessage, idDossier, decision, iban, bic, libelleMotif } = json;
  if (typeof idMessage !== 'string' || idMessage.trim() === '') {
    return { motif: MOTIFS.idMessage };
  }
  const id = idDepuisNumero(idDossier);
  if (id === null) return { motif: MOTIFS.idDossier };
  const commun = { idMessage, idDossier: id };
  if (decision === 'ACCEPTEE') {
    const ibanLu = normaliserIban(iban);
    if (!ibanLu) return { motif: MOTIFS.iban };
    const bicLu = normaliserBic(bic);
    if (!bicLu) return { motif: MOTIFS.bic };
    return { decision: { ...commun, decision, iban: ibanLu, bic: bicLu } };
  }
  if (decision === 'REFUSEE') {
    const motif = typeof libelleMotif === 'string' ? libelleMotif.trim() : '';
    return { decision: { ...commun, decision, motif: motif || MOTIF_NON_COMMUNIQUE } };
  }
  return { motif: MOTIFS.decision };
}

// Caractères de la référence : majuscules et chiffres sans 0, 1, I ni O (confusions à la
// saisie du libellé du virement)
export const ALPHABET_REFERENCE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const JOUR_PARIS = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// RG2 : SIP-<code SCPI>-<date d'acceptation AAAAMMJJ, heure de Paris>-<6 caractères>
// Ex. : SIP-COME-20261113-4HX8QA
export function referenceVirement(
  codeScpi: string,
  accepteeLe: Date,
  tirage: (n: number) => number = randomInt,
): string {
  const jour = JOUR_PARIS.format(accepteeLe).replaceAll('-', '');
  let suffixe = '';
  for (let i = 0; i < 6; i++) suffixe += ALPHABET_REFERENCE[tirage(ALPHABET_REFERENCE.length)];
  return `SIP-${codeScpi}-${jour}-${suffixe}`;
}

const MOTIF_REJET: Partial<Record<ResultatDecision, string>> = {
  dossier_inconnu: MOTIFS.dossierInconnu,
  deja_decide: MOTIFS.dejaDecide,
  code_scpi_inconnu: MOTIFS.codeScpi,
};

export function creerDecisionService(
  depot: DepotDecision,
  canal: Pick<CanalKafka, 'publier'>,
  log: Logger = logger,
  maintenant: () => Date = () => new Date(),
) {
  const tracer = (level: 'info' | 'warn', msg: string, champs: Record<string, unknown>) =>
    businessLog(log, level, 'service', 'DecisionService', 'traiter', msg, champs);

  // Règle C3 : message invalide publié sur le topic d'erreur, avec le motif et le message
  // tel que reçu (pour le rejouer). Kafka indisponible : l'erreur remonte, le message sera
  // relu.
  async function rejeter(message: MessageLu, json: Record<string, unknown> | null, motif: string) {
    await canal.publier(dlq(message.topic), message.cle ?? 'inconnu', {
      motif,
      topic: message.topic,
      rejeteLe: new Date().toISOString(),
      message: json ?? message.valeur,
    });
    tracer('warn', `Décision rejetée : ${motif}`, { resultat: 'rejete', motif });
    return 'rejete' as const;
  }

  async function traiter(message: MessageLu): Promise<ResultatTraitement> {
    const json = lireJson(message.valeur);
    const lu = lireDecision(json);
    if ('motif' in lu) return rejeter(message, json, lu.motif);

    const accepteeLe = maintenant();
    const resultat = await depot.enregistrer(lu.decision, message.topic, (code) =>
      referenceVirement(code, accepteeLe),
    );
    const champs = { resultat, idDossier: json?.idDossier, decision: lu.decision.decision };
    const motifRejet = MOTIF_REJET[resultat];
    if (motifRejet) return rejeter(message, json, motifRejet);
    if (resultat === 'doublon') {
      tracer('info', 'Décision déjà traitée, ignorée', champs);
      return 'doublon';
    }
    tracer(
      'info',
      resultat === 'acceptee'
        ? 'Décision : dossier passé à « Acceptée, en attente de paiement »'
        : 'Décision : dossier passé à « Refusée »',
      champs,
    );
    return 'traite';
  }

  return loggable('DecisionService', { traiter }, log);
}

export type DecisionService = ReturnType<typeof creerDecisionService>;
