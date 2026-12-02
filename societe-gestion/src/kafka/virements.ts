import { randomUUID } from 'node:crypto';
import type { Publier } from './accuses.js';
import { BIC_DEMO, IBAN_DEMO, type DepotDecisions } from './decisions.js';

// US-15 : la SCPI simulée reçoit sur son compte les virements émis par la banque de
// l'investisseur (topic banque.virement.v1, publié par banque-investisseur : idMessage,
// ibanBeneficiaire, bicBeneficiaire, montant, libelle, dateExecution AAAA-MM-JJ) et les
// rapproche de ses dossiers acceptés, dans cet ordre :
//   1. virement lisible (champs présents) ;
//   2. bénéficiaire = la SCPI (son IBAN et son BIC) ;
//   3. référence SIP-… présente dans le libellé, et fixée par la SCPI à une acceptation ;
//   4. montant = montant du dossier ;
//   5. dossier pas déjà payé.
// Tout est bon : « rapproché », la SCPI envoie le paiement à SCPI Invest sur
// scpi.souscription.paiement.v1 (contrat C3 : idMessage, idDossier, referenceVirement,
// montant, datePaiement, dateJouissance). Sinon : « anomalie » avec le motif, visible dans
// l'écran de la SCPI, et rien n'est envoyé. Chaque virement n'est traité qu'une fois.

export type StatutVirement = 'rapproche' | 'anomalie';

export type VirementRecu = {
  idMessage: string;
  iban: string | null;
  bic: string | null;
  montant: number | null;
  libelle: string | null;
  dateVirement: string | null; // AAAA-MM-JJ
  statut: StatutVirement;
  motifAnomalie: string | null;
  idDossier: string | null;
  referenceVirement: string | null;
  dateJouissance: string | null; // AAAA-MM-JJ
  recuLe: string; // ISO 8601
};

export type DepotVirements = {
  dejaRecu(idMessage: string): Promise<boolean>;
  // Un virement « rapproché » existe déjà pour cette référence
  referencePayee(reference: string): Promise<boolean>;
  enregistrer(virement: Omit<VirementRecu, 'recuLe'>): Promise<void>;
  // Les plus récents d'abord
  liste(): Promise<VirementRecu[]>;
  // US-18 : virements rapprochés (dossiers ponctuels payés), pour le registre des placements
  rapproches(): Promise<{ idDossier: string; referenceVirement: string; dateJouissance: string }[]>;
  // Remise à zéro des données de test : tous les virements, renvoie leur nombre
  vider(): Promise<number>;
};

export type MessagePaiement = {
  idMessage: string;
  idDossier: string;
  referenceVirement: string;
  montant: number;
  datePaiement: string;
  dateJouissance: string;
};

export const ANOMALIES = {
  illisible: 'Virement illisible : champ absent ou invalide',
  beneficiaire: 'Bénéficiaire inconnu : IBAN ou BIC différent de celui de la SCPI',
  referenceAbsente: 'Référence de virement absente du libellé',
  referenceInconnue: 'Référence de virement inconnue de la SCPI',
  dejaPaye: 'Dossier déjà payé : virement en double',
  jouissanceAvantVirement:
    'Date de jouissance imposée à l’acceptation antérieure à la date du virement',
} as const;

export const montantDifferent = (recu: number, attendu: number) =>
  `Montant reçu (${euros(recu)}) différent du montant attendu (${euros(attendu)})`;

const euros = (montant: number) =>
  `${montant.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

// Référence telle que fixée par la SCPI (decisions.ts), cherchée dans le libellé
const REFERENCE_DANS_LIBELLE = /SIP-[A-Z0-9]{2,10}-\d{8}-[A-Z0-9]{6}/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const normaliserIban = (iban: string) => iban.replace(/\s+/g, '').toUpperCase();
// BIC à 8 caractères = agence principale (XXX)
const normaliserBic = (bic: string) => {
  const b = bic.trim().toUpperCase();
  return b.length === 8 ? `${b}XXX` : b;
};
const centimes = (montant: number) => Math.round(montant * 100);

// Date d'entrée en jouissance : 1er jour du mois qui suit le paiement, décalé du délai de
// jouissance de la SCPI (en mois ; 0 si non communiqué).
// Ex. : payé le 24/11/2026, délai de 5 mois -> 01/05/2027
export function dateJouissance(datePaiement: string, delaiJouissance: number | null): string {
  const [annee, mois] = datePaiement.split('-').map(Number);
  const jour = new Date(Date.UTC(annee, mois + (delaiJouissance ?? 0), 1));
  return jour.toISOString().slice(0, 10);
}

type Lu = {
  idMessage: string;
  iban: string;
  bic: string;
  montant: number;
  libelle: string;
  dateVirement: string;
};

// Valeur Kafka -> virement, ou null si un champ manque
function lireVirement(json: Record<string, unknown> | null): Lu | null {
  if (!json) return null;
  const { idMessage, ibanBeneficiaire, bicBeneficiaire, montant, libelle, dateExecution } = json;
  const textes = [idMessage, ibanBeneficiaire, bicBeneficiaire, libelle];
  if (!textes.every((t) => typeof t === 'string' && t.trim() !== '')) return null;
  if (typeof montant !== 'number' || Number.isNaN(montant) || montant <= 0) return null;
  if (typeof dateExecution !== 'string' || !DATE.test(dateExecution)) return null;
  return {
    idMessage: idMessage as string,
    iban: normaliserIban(ibanBeneficiaire as string),
    bic: normaliserBic(bicBeneficiaire as string),
    montant,
    libelle: (libelle as string).trim(),
    dateVirement: dateExecution,
  };
}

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

export function creerReceptionVirements(
  publier: Publier | null,
  topicPaiement: string,
  virements: DepotVirements,
  decisions: Pick<DepotDecisions, 'attendu'>,
  nouvelId: () => string = randomUUID,
) {
  type Resultat = Pick<
    VirementRecu,
    'statut' | 'motifAnomalie' | 'idDossier' | 'referenceVirement' | 'dateJouissance'
  >;
  const anomalie = (motifAnomalie: string, referenceVirement: string | null = null): Resultat => ({
    statut: 'anomalie',
    motifAnomalie,
    idDossier: null,
    referenceVirement,
    dateJouissance: null,
  });

  // Contrôles 2 à 5, puis envoi du paiement si tout est bon
  async function rapprocher(v: Lu): Promise<Resultat> {
    if (v.iban !== IBAN_DEMO || v.bic !== BIC_DEMO) return anomalie(ANOMALIES.beneficiaire);
    const reference = REFERENCE_DANS_LIBELLE.exec(v.libelle.toUpperCase())?.[0] ?? null;
    if (!reference) return anomalie(ANOMALIES.referenceAbsente);
    const attendu = await decisions.attendu(reference);
    if (!attendu) return anomalie(ANOMALIES.referenceInconnue, reference);
    if (centimes(v.montant) !== centimes(attendu.montant)) {
      return anomalie(montantDifferent(v.montant, attendu.montant), reference);
    }
    if (await virements.referencePayee(reference)) return anomalie(ANOMALIES.dejaPaye, reference);
    // US-18, outil de test : jouissance imposée à l'acceptation, au plus tôt le jour du virement
    const imposee = attendu.jouissanceImposee ?? null;
    if (imposee && imposee < v.dateVirement) {
      return anomalie(ANOMALIES.jouissanceAvantVirement, reference);
    }

    const paiement: MessagePaiement = {
      idMessage: nouvelId(),
      idDossier: attendu.idDossier,
      referenceVirement: reference,
      montant: v.montant,
      datePaiement: v.dateVirement,
      dateJouissance: imposee ?? dateJouissance(v.dateVirement, attendu.delaiJouissance),
    };
    // Kafka indisponible : l'erreur remonte, le virement n'est pas enregistré et sera relu
    if (publier) await publier(topicPaiement, attendu.idDossier, paiement);
    return {
      statut: 'rapproche',
      motifAnomalie: null,
      idDossier: attendu.idDossier,
      referenceVirement: reference,
      dateJouissance: paiement.dateJouissance,
    };
  }

  return {
    // position : partition-offset du message, identifiant de repli d'un virement illisible
    async recevoir(valeur: string | null, position: string): Promise<VirementRecu | null> {
      const json = lireJson(valeur);
      const lu = lireVirement(json);
      const idMessage =
        lu?.idMessage ??
        (typeof json?.idMessage === 'string' ? json.idMessage : `kafka-${position}`);
      // Topic relu depuis le début à chaque démarrage : déjà traité, rien à refaire
      if (await virements.dejaRecu(idMessage)) return null;

      const resultat = lu ? await rapprocher(lu) : anomalie(ANOMALIES.illisible);
      const virement = {
        idMessage,
        iban: lu?.iban ?? null,
        bic: lu?.bic ?? null,
        montant: lu?.montant ?? null,
        libelle: lu?.libelle ?? null,
        dateVirement: lu?.dateVirement ?? null,
        ...resultat,
      };
      await virements.enregistrer(virement);
      return { ...virement, recuLe: new Date().toISOString() };
    },
    liste: () => virements.liste(),
  };
}

export type ReceptionVirements = ReturnType<typeof creerReceptionVirements>;
