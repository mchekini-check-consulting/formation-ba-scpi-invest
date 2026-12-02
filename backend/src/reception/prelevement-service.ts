import type { Logger } from 'pino';
import { dlq } from '../kafka/config.js';
import type { MessageLu } from '../kafka/lecteur.js';
import type { CanalKafka } from '../kafka/producteur.js';
import { businessLog, logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { lireJson } from './accuse-service.js';
import { MOTIF_NON_COMMUNIQUE } from './decision-service.js';
import { lireDate } from './paiement-service.js';

// US-18 (SCPI-266) : résultat d'un prélèvement de versement programmé, effectué par la SCPI
// partenaire (l'application ne prélève jamais : RG1). Message lu sur
// scpi.versement-programme.prelevement.v1 (format proposé par l'équipe, validé par le BA le
// 02/12/2026, sur le modèle du paiement et de la décision) :
//   idMessage, idVersement (V-<n>), resultat EFFECTUE | REJETE, datePrelevement, montant ;
//   EFFECTUE : referencePrelevement (PRL-<code SCPI>-<AAAAMMJJ>-<6 caractères>),
//              nombreParts (entier), prixPart, dateJouissance ;
//   REJETE   : codeMotif, libelleMotif facultatifs.
// - RG2 : EFFECTUE -> dossier « versement programmé », pleine propriété, « Paiement reçu,
//   investissement actif », avec parts, prix, montant, date de prélèvement et jouissance.
// - RG3 : cumul versé + montant, prochaine échéance + un intervalle, dernier prélèvement.
// - RG5 : REJETE -> aucun dossier, cumul inchangé, versement toujours « Actif », échéance
//   + un intervalle, rejet enregistré avec son motif (« Motif non communiqué par la SCPI »).
// - RG7, règles communes C3 : idMessage déjà traité -> ignoré ; champ obligatoire absent ou
//   versement inconnu -> rien n'est modifié, message publié sur <topic>.dlq avec le motif.
// - Mails (RG4, RG6) : hors de cette US (pas encore de serveur d'envoi), comme US-14 et US-15.
// Logs : numéro du versement et résultat seulement (jamais l'IBAN ni le motif).

export type Prelevement = {
  idMessage: string;
  idVersement: number;
  datePrelevement: string; // AAAA-MM-JJ
  montant: number;
} & (
  | {
      resultat: 'EFFECTUE';
      reference: string;
      nombreParts: number;
      prixPart: number;
      dateJouissance: string; // AAAA-MM-JJ
    }
  | { resultat: 'REJETE'; motif: string }
);

export type ResultatPrelevement =
  'effectue' | 'rejete' | 'doublon' | 'versement_inconnu' | 'reference_deja_utilisee';

export type DepotPrelevement = {
  // Dans une transaction : versement inconnu, idMessage déjà traité ou référence déjà
  // attribuée -> rien n'est écrit ; sinon idMessage retenu, dossier créé (EFFECTUE) et
  // versement mis à jour.
  enregistrer(prelevement: Prelevement, topic: string): Promise<ResultatPrelevement>;
};

export type ResultatTraitement = 'traite' | 'doublon' | 'rejete';

export const MOTIFS = {
  illisible: 'Message illisible : objet JSON attendu',
  idMessage: 'Champ obligatoire absent ou vide : idMessage',
  idVersement: 'Champ obligatoire absent ou invalide : idVersement (format V-<numéro>)',
  resultat: 'Champ obligatoire absent ou invalide : resultat (EFFECTUE ou REJETE)',
  datePrelevement: 'Champ obligatoire absent ou invalide : datePrelevement (date AAAA-MM-JJ)',
  montant: 'Champ obligatoire absent ou invalide : montant (nombre supérieur à 0)',
  reference:
    'Champ obligatoire absent ou invalide : referencePrelevement ' +
    '(format PRL-<code SCPI>-<AAAAMMJJ>-<6 caractères>)',
  nombreParts: 'Champ obligatoire absent ou invalide : nombreParts (nombre entier supérieur à 0)',
  prixPart: 'Champ obligatoire absent ou invalide : prixPart (nombre supérieur à 0)',
  montantIncoherent: 'montant différent de nombreParts × prixPart',
  dateJouissance: 'Champ obligatoire absent ou invalide : dateJouissance (date AAAA-MM-JJ)',
  jouissanceAvantPrelevement: 'dateJouissance antérieure à datePrelevement',
  versementInconnu: 'Versement programmé inconnu',
  referenceDejaUtilisee: 'Référence de prélèvement déjà attribuée à un autre dossier',
} as const;

// Référence fixée par la SCPI, sur le modèle de la référence de virement (US-15) :
// PRL-<code SCPI>-<AAAAMMJJ>-<6 caractères sans 0, 1, I ni O>. Ex. : PRL-TREU-20261205-4HX8QA
export const FORMAT_REFERENCE_PRELEVEMENT = /^PRL-[A-Z0-9]{2,10}-\d{8}-[2-9A-HJ-NP-Z]{6}$/;

export function normaliserReferencePrelevement(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null;
  const reference = valeur.trim().toUpperCase();
  return FORMAT_REFERENCE_PRELEVEMENT.test(reference) ? reference : null;
}

// « V-2002 » -> 2002 (numéro affiché à l'investisseur et transmis dans le mandat, US-17)
export function idDepuisNumeroVersement(valeur: unknown): number | null {
  if (typeof valeur !== 'string') return null;
  const lu = /^V-([1-9]\d{0,14})$/.exec(valeur.trim().toUpperCase());
  return lu ? Number(lu[1]) : null;
}

const positif = (valeur: unknown): valeur is number =>
  typeof valeur === 'number' && Number.isFinite(valeur) && valeur > 0;

const centimes = (montant: number) => Math.round(montant * 100);

// Message C3 -> prélèvement, ou motif du rejet (premier champ en défaut)
export function lirePrelevement(
  json: Record<string, unknown> | null,
): { prelevement: Prelevement } | { motif: string } {
  if (!json) return { motif: MOTIFS.illisible };
  const { idMessage, idVersement, resultat, datePrelevement, montant } = json;
  if (typeof idMessage !== 'string' || idMessage.trim() === '') {
    return { motif: MOTIFS.idMessage };
  }
  const id = idDepuisNumeroVersement(idVersement);
  if (id === null) return { motif: MOTIFS.idVersement };
  if (resultat !== 'EFFECTUE' && resultat !== 'REJETE') return { motif: MOTIFS.resultat };
  const date = lireDate(datePrelevement);
  if (!date) return { motif: MOTIFS.datePrelevement };
  if (!positif(montant)) return { motif: MOTIFS.montant };
  const commun = { idMessage, idVersement: id, datePrelevement: date, montant };

  if (resultat === 'REJETE') {
    const libelle = typeof json.libelleMotif === 'string' ? json.libelleMotif.trim() : '';
    return {
      prelevement: { ...commun, resultat, motif: libelle || MOTIF_NON_COMMUNIQUE },
    };
  }
  return lireEffectue(json, commun);
}

// Prélèvement effectué : référence, parts × prix = montant, jouissance au plus tôt le jour
// du prélèvement
function lireEffectue(
  json: Record<string, unknown>,
  commun: { idMessage: string; idVersement: number; datePrelevement: string; montant: number },
): { prelevement: Prelevement } | { motif: string } {
  const { datePrelevement: date, montant } = commun;
  const { referencePrelevement, nombreParts, prixPart, dateJouissance } = json;
  const reference = normaliserReferencePrelevement(referencePrelevement);
  if (!reference) return { motif: MOTIFS.reference };
  if (!positif(nombreParts) || !Number.isInteger(nombreParts)) {
    return { motif: MOTIFS.nombreParts };
  }
  if (!positif(prixPart)) return { motif: MOTIFS.prixPart };
  if (centimes(nombreParts * prixPart) !== centimes(montant)) {
    return { motif: MOTIFS.montantIncoherent };
  }
  const jouissance = lireDate(dateJouissance);
  if (!jouissance) return { motif: MOTIFS.dateJouissance };
  if (jouissance < date) return { motif: MOTIFS.jouissanceAvantPrelevement };
  return {
    prelevement: {
      ...commun,
      resultat: 'EFFECTUE',
      reference,
      nombreParts,
      prixPart,
      dateJouissance: jouissance,
    },
  };
}

const MOTIF_REJET: Partial<Record<ResultatPrelevement, string>> = {
  versement_inconnu: MOTIFS.versementInconnu,
  reference_deja_utilisee: MOTIFS.referenceDejaUtilisee,
};

const LIBELLE: Record<'effectue' | 'rejete', string> = {
  effectue: 'Prélèvement effectué : dossier créé, versement mis à jour',
  rejete: 'Prélèvement rejeté : versement mis à jour, aucun dossier',
};

export function creerPrelevementService(
  depot: DepotPrelevement,
  canal: Pick<CanalKafka, 'publier'>,
  log: Logger = logger,
) {
  const tracer = (level: 'info' | 'warn', msg: string, champs: Record<string, unknown>) =>
    businessLog(log, level, 'service', 'PrelevementService', 'traiter', msg, champs);

  // Règle C3 : message invalide publié sur le topic d'erreur, avec le motif et le message
  // tel que reçu. Kafka indisponible : l'erreur remonte, le message sera relu.
  async function rejeter(message: MessageLu, json: Record<string, unknown> | null, motif: string) {
    await canal.publier(dlq(message.topic), message.cle ?? 'inconnu', {
      motif,
      topic: message.topic,
      rejeteLe: new Date().toISOString(),
      message: json ?? message.valeur,
    });
    tracer('warn', `Prélèvement rejeté : ${motif}`, { resultat: 'rejete', motif });
    return 'rejete' as const;
  }

  async function traiter(message: MessageLu): Promise<ResultatTraitement> {
    const json = lireJson(message.valeur);
    const lu = lirePrelevement(json);
    if ('motif' in lu) return rejeter(message, json, lu.motif);

    const resultat = await depot.enregistrer(lu.prelevement, message.topic);
    const motifRejet = MOTIF_REJET[resultat];
    if (motifRejet) return rejeter(message, json, motifRejet);
    const champs = { resultat, versement: `V-${lu.prelevement.idVersement}` };
    if (resultat === 'doublon') {
      tracer('info', 'Prélèvement déjà traité, ignoré', champs);
      return 'doublon';
    }
    tracer('info', LIBELLE[resultat as 'effectue' | 'rejete'], champs);
    return 'traite';
  }

  return loggable('PrelevementService', { traiter }, log);
}

export type PrelevementService = ReturnType<typeof creerPrelevementService>;
