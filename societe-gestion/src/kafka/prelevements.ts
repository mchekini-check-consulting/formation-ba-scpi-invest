import { randomInt, randomUUID } from 'node:crypto';
import { ErreurEnvoi, KAFKA_DESACTIVE, type Publier } from './accuses.js';
import type { MandatRecu } from './boite.js';
import { dateSaisie } from './dates.js';
import { ALPHABET_REFERENCE, CODE_MOTIF_DEMO } from './decisions.js';
import { dateJouissance } from './virements.js';

// Outil de test (EN-04 RG2, US-18) : la SCPI simulée prélève l'investisseur à chaque
// échéance d'un mandat de versement programmé reçu (US-17), et envoie le résultat à SCPI
// Invest sur scpi.versement-programme.prelevement.v1 (format validé par le BA le
// 02/12/2026) : idMessage, idVersement, resultat EFFECTUE | REJETE, datePrelevement,
// montant ; EFFECTUE : referencePrelevement, nombreParts, prixPart, dateJouissance ;
// REJETE : codeMotif, libelleMotif facultatifs.
// En même temps, elle prévient la banque de l'investisseur (banque.mouvement.v1) : un débit,
// effectué ou rejeté, visible dans l'écran « Ma banque ».
// Variantes :
//   effectue -> échéance suivante prélevée : parts et prix du mandat, jouissance = 1er du
//               mois qui suit, plus le délai de jouissance (comme un virement, US-15)
//   rejete   -> échéance suivante rejetée, avec le libellé du motif saisi, ou sans motif
//   doublon  -> renvoie à l'identique le dernier résultat envoyé pour ce versement
//   invalide -> sans resultat (champ obligatoire absent)
// Échéance prélevée : n° <nombre de prélèvements déjà envoyés> du calendrier du mandat,
// recalculée depuis le premier prélèvement (31/01 -> 28/02 -> 31/03), comme SCPI Invest.
// Outil de test (option 1 du BA, 02/12/2026) : date du prélèvement et date de jouissance
// imposables (vides : l'échéance et la jouissance calculées) ; jouissance au plus tôt le
// jour du prélèvement. L'échéance suivante avance toujours d'un intervalle.
// Les messages ne contiennent aucune donnée de l'investisseur.

export const VARIANTES_PRELEVEMENT = ['effectue', 'rejete', 'doublon', 'invalide'] as const;
export type VariantePrelevement = (typeof VARIANTES_PRELEVEMENT)[number];

export const FORMAT_VERSEMENT = /^V-[1-9]\d{0,14}$/;
const LONGUEUR_MAX_MOTIF = 200;
const TENTATIVES_REFERENCE = 5;

export type MessagePrelevement = {
  idMessage: string;
  idVersement: string;
  resultat?: 'EFFECTUE' | 'REJETE';
  datePrelevement: string;
  montant: number;
  referencePrelevement?: string;
  nombreParts?: number;
  prixPart?: number;
  dateJouissance?: string;
  codeMotif?: string;
  libelleMotif?: string;
};

// Mouvement sur le compte de l'investisseur, pour sa banque (format validé le 02/12/2026)
export type MessageMouvement = {
  idMessage: string;
  sens: 'DEBIT' | 'CREDIT';
  nature: 'PRELEVEMENT' | 'REVENUS';
  statut: 'EFFECTUE' | 'REJETE';
  emetteur: string;
  montant: number;
  date: string; // AAAA-MM-JJ
  libelle: string;
  motif: string | null;
};

// Prélèvement déjà envoyé, tel qu'affiché dans l'écran de test
export type PrelevementEnvoye = {
  idMessage: string;
  resultat: 'EFFECTUE' | 'REJETE';
  datePrelevement: string;
  montant: number;
  referencePrelevement: string | null;
  nombreParts: number | null;
  dateJouissance: string | null;
  libelleMotif: string | null;
  envoyeLe: string; // ISO 8601
};

// Prélèvements envoyés, gardés en base (src/db/depots.ts) : ils survivent à un redémarrage
export type DepotPrelevements = {
  enregistrer(message: MessagePrelevement, codeScpi: string): Promise<void>;
  // Nombre de prélèvements envoyés (effectués et rejetés) pour ce versement
  nombre(idVersement: string): Promise<number>;
  // Dernier prélèvement envoyé pour ce versement (variante doublon), ou null
  dernier(idVersement: string): Promise<MessagePrelevement | null>;
  referencePrise(reference: string): Promise<boolean>;
  // Prélèvements envoyés par versement, du plus récent au plus ancien
  parVersement(): Promise<Record<string, PrelevementEnvoye[]>>;
  // US-18 : prélèvements effectués, pour le registre des placements (revenus)
  effectues(): Promise<
    {
      idVersement: string;
      referencePrelevement: string;
      codeScpi: string;
      nombreParts: number;
      dateJouissance: string;
    }[]
  >;
  // Remise à zéro des données de test : tous les prélèvements, renvoie leur nombre
  vider(): Promise<number>;
};

// Même jour du mois, n mois plus tard ; ramené au dernier jour d'un mois plus court
// (règle de SCPI Invest, US-17)
export function ajouterMois(iso: string, mois: number): string {
  const [a, m, j] = iso.split('-').map(Number);
  const dernierJour = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(j, dernierJour))).toISOString().slice(0, 10);
}

// Échéance n° k du mandat (0 = premier prélèvement)
export const echeance = (
  mandat: Pick<MandatRecu, 'datePremierPrelevement' | 'intervalleMois'>,
  k: number,
) => ajouterMois(mandat.datePremierPrelevement, k * mandat.intervalleMois);

// PRL-<code SCPI>-<date du prélèvement AAAAMMJJ>-<6 caractères sans 0, 1, I ni O>
export function referencePrelevement(
  codeScpi: string,
  datePrelevement: string,
  tirage: (n: number) => number = randomInt,
): string {
  let suffixe = '';
  for (let i = 0; i < 6; i++) suffixe += ALPHABET_REFERENCE[tirage(ALPHABET_REFERENCE.length)];
  return `PRL-${codeScpi.toUpperCase()}-${datePrelevement.replaceAll('-', '')}-${suffixe}`;
}

export function creerEnvoiPrelevements(
  publier: Publier | null,
  topics: { prelevement: string; mouvement: string },
  depot: DepotPrelevements,
  // Mandat reçu par la SCPI (boîte des mandats), ou null
  mandatDe: (idVersement: string) => MandatRecu | null,
  nouvelId: () => string = randomUUID,
  tirage: (n: number) => number = randomInt,
) {
  async function referenceLibre(codeScpi: string, datePrelevement: string): Promise<string> {
    for (let i = 0; i < TENTATIVES_REFERENCE; i++) {
      const reference = referencePrelevement(codeScpi, datePrelevement, tirage);
      if (!(await depot.referencePrise(reference))) return reference;
    }
    throw new Error('Référence de prélèvement : aucune référence libre après 5 tirages');
  }

  async function nouveauPrelevement(
    mandat: MandatRecu,
    variante: 'effectue' | 'rejete' | 'invalide',
    motif: string,
    dates: { datePrelevement?: string; dateJouissance?: string },
  ): Promise<MessagePrelevement> {
    const datePrelevement =
      dates.datePrelevement ?? echeance(mandat, await depot.nombre(mandat.idVersement));
    const montant = Math.round(mandat.nombreParts * mandat.prixPart * 100) / 100;
    const message: MessagePrelevement = {
      idMessage: nouvelId(),
      idVersement: mandat.idVersement,
      datePrelevement,
      montant,
    };
    if (variante === 'effectue') {
      Object.assign(message, {
        resultat: 'EFFECTUE',
        referencePrelevement: await referenceLibre(mandat.codeScpi, datePrelevement),
        nombreParts: mandat.nombreParts,
        prixPart: mandat.prixPart,
        dateJouissance:
          dates.dateJouissance ?? dateJouissance(datePrelevement, mandat.delaiJouissance),
      });
    } else if (variante === 'rejete') {
      message.resultat = 'REJETE';
      if (motif) Object.assign(message, { codeMotif: CODE_MOTIF_DEMO, libelleMotif: motif });
    }
    return message;
  }

  const mouvement = (
    m: MessagePrelevement,
    codeScpi: string,
    nomScpi: string | null,
  ): MessageMouvement => ({
    idMessage: nouvelId(),
    sens: 'DEBIT',
    nature: 'PRELEVEMENT',
    statut: m.resultat === 'REJETE' ? 'REJETE' : 'EFFECTUE',
    emetteur: nomScpi ?? `SCPI ${codeScpi}`,
    montant: m.montant,
    date: m.datePrelevement,
    libelle: `Versement programmé ${m.idVersement}`,
    motif: m.resultat === 'REJETE' ? (m.libelleMotif ?? null) : null,
  });

  return {
    async envoyer(
      idVersement: unknown,
      variante: unknown,
      libelleMotif: unknown = '',
      dates: { datePrelevement?: unknown; dateJouissance?: unknown } = {},
    ): Promise<MessagePrelevement> {
      if (typeof idVersement !== 'string' || !FORMAT_VERSEMENT.test(idVersement)) {
        throw new ErreurEnvoi(400, 'idVersement attendu au format V-<numéro>.');
      }
      if (!VARIANTES_PRELEVEMENT.includes(variante as VariantePrelevement)) {
        throw new ErreurEnvoi(400, `variante attendue : ${VARIANTES_PRELEVEMENT.join(', ')}.`);
      }
      const motif = typeof libelleMotif === 'string' ? libelleMotif.trim() : '';
      if (motif.length > LONGUEUR_MAX_MOTIF) {
        throw new ErreurEnvoi(400, `libelleMotif : ${LONGUEUR_MAX_MOTIF} caractères au plus.`);
      }
      const imposees = {
        datePrelevement: dateSaisie(dates.datePrelevement, 'datePrelevement'),
        dateJouissance: dateSaisie(dates.dateJouissance, 'dateJouissance'),
      };
      if (!publier) throw new ErreurEnvoi(503, KAFKA_DESACTIVE);

      if (variante === 'doublon') {
        const dernier = await depot.dernier(idVersement);
        if (!dernier) {
          throw new ErreurEnvoi(
            409,
            'Aucun prélèvement déjà envoyé pour ce versement : rien à renvoyer.',
          );
        }
        await publier(topics.prelevement, idVersement, dernier);
        return dernier;
      }

      // La SCPI ne prélève que sur un mandat qu'elle a reçu (montant, calendrier, jouissance)
      const mandat = mandatDe(idVersement);
      if (!mandat) {
        throw new ErreurEnvoi(409, 'Mandat absent de la boîte de la SCPI : rien à prélever.');
      }
      const message = await nouveauPrelevement(
        mandat,
        variante as 'effectue' | 'rejete' | 'invalide',
        motif,
        imposees,
      );
      if (message.dateJouissance && message.dateJouissance < message.datePrelevement) {
        throw new ErreurEnvoi(
          400,
          'dateJouissance : au plus tôt le jour du prélèvement (sinon SCPI Invest le rejette).',
        );
      }
      await publier(topics.prelevement, idVersement, message);
      // Enregistré (et la banque prévenue) seulement une fois publié ; l'invalide ne l'est pas
      if (variante !== 'invalide') {
        await publier(
          topics.mouvement,
          idVersement,
          mouvement(message, mandat.codeScpi, mandat.nomScpi),
        );
        await depot.enregistrer(message, mandat.codeScpi);
      }
      return message;
    },
    // Par mandat reçu : prochaine échéance à prélever et prélèvements déjà envoyés
    async etat(mandats: MandatRecu[]) {
      const envoyes = await depot.parVersement();
      return Object.fromEntries(
        mandats.map((mandat) => {
          const liste = envoyes[mandat.idVersement] ?? [];
          return [
            mandat.idVersement,
            { prochaineEcheance: echeance(mandat, liste.length), envoyes: liste },
          ];
        }),
      );
    },
  };
}

export type EnvoiPrelevements = ReturnType<typeof creerEnvoiPrelevements>;
