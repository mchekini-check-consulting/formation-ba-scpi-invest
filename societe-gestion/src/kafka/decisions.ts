import { randomInt, randomUUID } from 'node:crypto';
import {
  ErreurEnvoi,
  FORMAT_DOSSIER,
  KAFKA_DESACTIVE,
  type DepotAccuses,
  type Publier,
} from './accuses.js';
import type { DossierRecu } from './boite.js';
import { dateSaisie } from './dates.js';

// Outil de test (EN-04 RG2, US-14) : la SCPI simulée envoie à SCPI Invest sa décision sur
// un dossier, sur scpi.souscription.decision.v1 (contrat C3 : idMessage, idDossier,
// decision ACCEPTEE | REFUSEE, iban, bic, referenceVirement, codeMotif, libelleMotif).
// Variantes :
//   acceptee -> ACCEPTEE avec l'IBAN et le BIC de la SCPI (compte de démonstration) et la
//               référence de virement fixée par la SCPI (US-15) ; le dossier doit avoir été
//               reçu (boîte) : la SCPI garde son code, son montant et son délai de jouissance
//   refusee  -> REFUSEE, avec le libellé du motif saisi (obligatoire, AN-46)
//   doublon  -> renvoie à l'identique la dernière décision envoyée pour ce dossier
//   invalide -> sans decision (champ obligatoire absent)
// AN-46 : la SCPI n'accepte ni ne refuse un dossier dont elle n'a pas encore envoyé
// l'accusé de réception (409). Doublon et invalide (tests des règles C3) restent libres.
// Le message ne contient aucune donnée de l'investisseur.
export const VARIANTES_DECISION = ['acceptee', 'refusee', 'doublon', 'invalide'] as const;
export type VarianteDecision = (typeof VARIANTES_DECISION)[number];

export type MessageDecision = {
  idMessage: string;
  idDossier: string;
  decision?: 'ACCEPTEE' | 'REFUSEE';
  iban?: string;
  bic?: string;
  referenceVirement?: string;
  codeMotif?: string;
  libelleMotif?: string;
};

// Caractères de la référence : majuscules et chiffres sans 0, 1, I ni O (confusions à la
// saisie du libellé du virement)
export const ALPHABET_REFERENCE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const JOUR_PARIS = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
// Tirages d'une référence déjà prise (32^6 possibilités par SCPI et par jour : une seconde
// tentative est déjà exceptionnelle)
const TENTATIVES_REFERENCE = 5;

// US-15 : référence de virement fixée par la SCPI à l'acceptation, que l'investisseur
// recopie dans le libellé de son virement : SIP-<code SCPI>-<date d'acceptation AAAAMMJJ,
// heure de Paris>-<6 caractères>. Ex. : SIP-COME-20261113-4HX8QA
export function referenceVirement(
  codeScpi: string,
  accepteeLe: Date,
  tirage: (n: number) => number = randomInt,
): string {
  const jour = JOUR_PARIS.format(accepteeLe).replaceAll('-', '');
  let suffixe = '';
  for (let i = 0; i < 6; i++) suffixe += ALPHABET_REFERENCE[tirage(ALPHABET_REFERENCE.length)];
  return `SIP-${codeScpi.toUpperCase()}-${jour}-${suffixe}`;
}

// Compte de la SCPI simulée, où l'investisseur fait son virement (IBAN d'exemple, clé
// valide, aucun compte réel)
export const IBAN_DEMO = 'FR7630006000011234567890189';
export const BIC_DEMO = 'AGRIFRPPXXX';
// Code du motif saisi librement dans l'écran de test (C3 ne fixe pas la liste des codes)
export const CODE_MOTIF_DEMO = 'AUTRE';
const LONGUEUR_MAX_MOTIF = 200;

// AN-46 : messages renvoyés à l'écran de test
export const SANS_ACCUSE =
  'Accusé de réception pas encore envoyé pour ce dossier : envoyez-le avant d’accepter ou de refuser.';
export const MOTIF_OBLIGATOIRE = 'Motif du refus obligatoire : saisissez-le avant de refuser.';

// Décision déjà envoyée, telle qu'affichée dans l'écran de test
export type DecisionEnvoyee = {
  idMessage: string;
  decision: 'ACCEPTEE' | 'REFUSEE';
  libelleMotif: string | null;
  referenceVirement: string | null;
  envoyeeLe: string; // ISO 8601
};

// US-15 : ce que la SCPI attend d'un dossier accepté, retrouvé par la référence du virement.
// US-18, outil de test : date de jouissance imposée à l'acceptation (AAAA-MM-JJ), à la place
// de la date calculée au paiement ; null : calculée.
export type Attendu = DossierRecu & { idDossier: string; jouissanceImposee?: string | null };

// Décisions envoyées, gardées en base (src/db/depots.ts) : elles survivent à un
// redémarrage du simulateur (déploiement en dev)
export type DepotDecisions = {
  // dossier : repris du dossier reçu pour une acceptation (US-15), absent pour un refus
  enregistrer(
    message: MessageDecision,
    dossier?: DossierRecu & { jouissanceImposee?: string },
  ): Promise<void>;
  // Dernière décision envoyée pour ce dossier (variante doublon), ou null
  derniere(idDossier: string): Promise<MessageDecision | null>;
  // Décisions envoyées par dossier, de la plus récente à la plus ancienne
  parDossier(): Promise<Record<string, DecisionEnvoyee[]>>;
  // US-15 : référence déjà attribuée à une acceptation
  referencePrise(reference: string): Promise<boolean>;
  // US-15 : dossier accepté avec cette référence, ou null
  attendu(reference: string): Promise<Attendu | null>;
  // Remise à zéro des données de test : toutes les décisions, renvoie leur nombre
  vider(): Promise<number>;
};

// Demande de l'outil de test : numéro de dossier, variante, longueur du motif ; ErreurEnvoi 400
// si l'un est invalide
function lireDemande(
  idDossier: unknown,
  variante: unknown,
  libelleMotif: unknown,
): asserts idDossier is string {
  if (typeof idDossier !== 'string' || !FORMAT_DOSSIER.test(idDossier)) {
    throw new ErreurEnvoi(400, 'idDossier attendu au format BS-<année>-<numéro>.');
  }
  if (!VARIANTES_DECISION.includes(variante as VarianteDecision)) {
    throw new ErreurEnvoi(400, `variante attendue : ${VARIANTES_DECISION.join(', ')}.`);
  }
  if (variante === 'refusee' && !motifDe(libelleMotif)) {
    throw new ErreurEnvoi(400, MOTIF_OBLIGATOIRE);
  }
  if (motifDe(libelleMotif).length > LONGUEUR_MAX_MOTIF) {
    throw new ErreurEnvoi(400, `libelleMotif : ${LONGUEUR_MAX_MOTIF} caractères au plus.`);
  }
}

const motifDe = (libelleMotif: unknown) =>
  typeof libelleMotif === 'string' ? libelleMotif.trim() : '';

// US-18, outil de test : dossier repris pour l'acceptation, avec la jouissance imposée
const avecJouissance = (dossier: DossierRecu | null, jouissanceImposee?: string) =>
  dossier ? { ...dossier, ...(jouissanceImposee ? { jouissanceImposee } : {}) } : undefined;

export function creerEnvoiDecisions(
  publier: Publier | null,
  topic: string,
  depot: DepotDecisions,
  // US-15 : dossier reçu par la SCPI (boîte), ou null
  dossierDe: (idDossier: string) => DossierRecu | null,
  // AN-46 : accusés de réception envoyés par la SCPI (accuses.ts)
  accuses: Pick<DepotAccuses, 'dernier'>,
  nouvelId: () => string = randomUUID,
  maintenant: () => Date = () => new Date(),
  tirage: (n: number) => number = randomInt,
) {
  // Référence pas encore attribuée : jusqu'à 5 tirages
  async function referenceLibre(codeScpi: string): Promise<string> {
    const accepteeLe = maintenant();
    for (let i = 0; i < TENTATIVES_REFERENCE; i++) {
      const reference = referenceVirement(codeScpi, accepteeLe, tirage);
      if (!(await depot.referencePrise(reference))) return reference;
    }
    throw new Error('Référence de virement : aucune référence libre après 5 tirages');
  }

  async function nouvelleDecision(
    idDossier: string,
    variante: Exclude<VarianteDecision, 'doublon'>,
    libelleMotif: string,
    dossier: DossierRecu | null,
  ): Promise<MessageDecision> {
    const message: MessageDecision = { idMessage: nouvelId(), idDossier };
    if (variante === 'acceptee' && dossier) {
      Object.assign(message, {
        decision: 'ACCEPTEE',
        iban: IBAN_DEMO,
        bic: BIC_DEMO,
        referenceVirement: await referenceLibre(dossier.codeScpi),
      });
    } else if (variante === 'refusee') {
      message.decision = 'REFUSEE';
      Object.assign(message, { codeMotif: CODE_MOTIF_DEMO, libelleMotif });
    }
    return message;
  }

  // Doublon : la dernière décision envoyée pour ce dossier, renvoyée telle quelle
  async function derniereDecision(idDossier: string): Promise<MessageDecision> {
    const derniere = await depot.derniere(idDossier);
    if (!derniere) {
      throw new ErreurEnvoi(409, 'Aucune décision déjà envoyée pour ce dossier : rien à renvoyer.');
    }
    return derniere;
  }

  return {
    async envoyer(
      idDossier: unknown,
      variante: unknown,
      libelleMotif: unknown = '',
      dateJouissance?: unknown,
    ): Promise<MessageDecision> {
      lireDemande(idDossier, variante, libelleMotif);
      const motif = motifDe(libelleMotif);
      const jouissanceImposee =
        variante === 'acceptee' ? dateSaisie(dateJouissance, 'dateJouissance') : undefined;
      if (!publier) throw new ErreurEnvoi(503, KAFKA_DESACTIVE);

      // AN-46 : pas de décision avant l'accusé de réception
      const decide = variante === 'acceptee' || variante === 'refusee';
      if (decide && !(await accuses.dernier(idDossier))) {
        throw new ErreurEnvoi(409, SANS_ACCUSE);
      }
      // US-15 : la SCPI n'accepte qu'un dossier qu'elle a reçu (montant et code à reprendre)
      const dossier = variante === 'acceptee' ? dossierDe(idDossier) : null;
      if (variante === 'acceptee' && !dossier) {
        throw new ErreurEnvoi(
          409,
          'Dossier absent de la boîte de la SCPI : impossible de fixer la référence de virement.',
        );
      }

      const message =
        variante === 'doublon'
          ? await derniereDecision(idDossier)
          : await nouvelleDecision(
              idDossier,
              variante as Exclude<VarianteDecision, 'doublon'>,
              motif,
              dossier,
            );
      // Enregistrée seulement une fois publiée : une décision non envoyée n'apparaît pas
      await publier(topic, idDossier, message);
      if (decide) {
        await depot.enregistrer(message, avecJouissance(dossier, jouissanceImposee));
      }
      return message;
    },
    historique: () => depot.parDossier(),
  };
}

export type EnvoiDecisions = ReturnType<typeof creerEnvoiDecisions>;
