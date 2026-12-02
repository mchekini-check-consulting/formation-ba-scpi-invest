import { randomUUID } from 'node:crypto';
import type { Publier } from '../kafka.js';

// US-15 : l'investisseur fait, depuis sa banque (simulée), le virement demandé par la SCPI
// dans le mail d'acceptation : IBAN et BIC de la SCPI, montant, libellé contenant la
// référence de virement. La banque contrôle la forme (comme une vraie banque : IBAN valide,
// montant positif, libellé SEPA de 140 caractères au plus) mais pas le fond : c'est la SCPI
// qui rapproche le virement de son dossier. Le virement est publié sur banque.virement.v1
// (idMessage, ibanBeneficiaire, bicBeneficiaire, montant, libelle, dateExecution AAAA-MM-JJ),
// clé = IBAN du bénéficiaire, puis gardé pour l'historique de l'écran.

export type Virement = {
  idMessage: string;
  ibanBeneficiaire: string;
  bicBeneficiaire: string;
  montant: number;
  libelle: string;
  dateExecution: string; // AAAA-MM-JJ, heure de Paris
};

export type VirementEmis = Virement & { emisLe: string }; // ISO 8601

export type DepotVirements = {
  enregistrer(virement: Virement): Promise<void>;
  // Les plus récents d'abord
  liste(): Promise<VirementEmis[]>;
  // Remise à zéro des données de test : tous les virements, renvoie leur nombre
  vider(): Promise<number>;
};

// Erreur à renvoyer telle quelle à l'écran (code HTTP + message en français)
export class ErreurVirement extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ErreurVirement';
  }
}

export const KAFKA_DESACTIVE =
  'Envoi Kafka désactivé : KAFKA_BOOTSTRAP_SERVERS absente dans cet environnement.';
export const MONTANT_MAX = 1_000_000;
export const LONGUEUR_MAX_LIBELLE = 140;
// Kafka qui ne répond pas : l'écran reçoit une erreur au lieu d'attendre indéfiniment
export const DELAI_KAFKA_MS = 10_000;
export const KAFKA_MUET = 'Kafka ne répond pas : le virement n’a pas été envoyé, réessayez.';

// Publication abandonnée au bout du délai (503). Rare cas limite : Kafka peut encore
// l'accepter après coup ; le virement n'est alors pas dans l'historique de la banque.
async function publierAvecDelai(publication: Promise<unknown>, delaiMs: number): Promise<void> {
  let minuterie: NodeJS.Timeout | undefined;
  const delai = new Promise<never>((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new ErreurVirement(503, KAFKA_MUET)), delaiMs);
  });
  try {
    await Promise.race([publication, delai]);
  } finally {
    clearTimeout(minuterie);
  }
}

export const ERREURS = {
  iban: 'IBAN du bénéficiaire invalide (format ou clé de contrôle).',
  bic: 'BIC du bénéficiaire invalide (8 ou 11 caractères).',
  montant: `Montant invalide : nombre positif, 2 décimales au plus, ${MONTANT_MAX.toLocaleString('fr-FR')} € au plus.`,
  libelle: `Libellé obligatoire, ${LONGUEUR_MAX_LIBELLE} caractères au plus.`,
  dateExecution: 'Date du virement invalide (AAAA-MM-JJ, entre 2000 et 2099).',
} as const;

// US-18, outil de test (option 1 validée par le BA le 02/12/2026) : date du virement
// choisie par le testeur, passée ou future, pour simuler un paiement ancien ou à venir ;
// absente : aujourd'hui (heure de Paris). Date calendaire existante, années 2000 à 2099.
export function lireDateExecution(valeur: unknown): string | null {
  if (typeof valeur !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(valeur)) return null;
  const date = new Date(`${valeur}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(valeur) ? valeur : null;
}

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

function lireMontant(valeur: unknown): number | null {
  const montant = typeof valeur === 'string' ? Number(valeur.replace(',', '.')) : valeur;
  if (typeof montant !== 'number' || !Number.isFinite(montant)) return null;
  if (montant <= 0 || montant > MONTANT_MAX) return null;
  return Math.abs(Math.round(montant * 100) - montant * 100) < 1e-6 ? montant : null;
}

const JOUR_PARIS = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function creerServiceVirements(
  publier: Publier | null,
  topic: string,
  depot: DepotVirements,
  nouvelId: () => string = randomUUID,
  maintenant: () => Date = () => new Date(),
  delaiKafkaMs = DELAI_KAFKA_MS,
) {
  return {
    async emettre(corps: Record<string, unknown>): Promise<Virement> {
      const ibanBeneficiaire = normaliserIban(corps.ibanBeneficiaire);
      if (!ibanBeneficiaire) throw new ErreurVirement(400, ERREURS.iban);
      const bicBeneficiaire = normaliserBic(corps.bicBeneficiaire);
      if (!bicBeneficiaire) throw new ErreurVirement(400, ERREURS.bic);
      const montant = lireMontant(corps.montant);
      if (montant === null) throw new ErreurVirement(400, ERREURS.montant);
      const libelle = typeof corps.libelle === 'string' ? corps.libelle.trim() : '';
      if (!libelle || libelle.length > LONGUEUR_MAX_LIBELLE) {
        throw new ErreurVirement(400, ERREURS.libelle);
      }
      const choisie = corps.dateExecution;
      const dateExecution =
        choisie === undefined || choisie === null || choisie === ''
          ? JOUR_PARIS.format(maintenant())
          : lireDateExecution(choisie);
      if (!dateExecution) throw new ErreurVirement(400, ERREURS.dateExecution);
      if (!publier) throw new ErreurVirement(503, KAFKA_DESACTIVE);

      const virement: Virement = {
        idMessage: nouvelId(),
        ibanBeneficiaire,
        bicBeneficiaire,
        montant,
        libelle,
        dateExecution,
      };
      // Gardé seulement une fois publié : un virement non envoyé n'apparaît pas
      await publierAvecDelai(publier(topic, ibanBeneficiaire, virement), delaiKafkaMs);
      await depot.enregistrer(virement);
      return virement;
    },
    liste: () => depot.liste(),
    // Outil de test (écran « Boîte de la SCPI ») : historique vidé
    remettreAZero: async () => ({ virements: await depot.vider() }),
  };
}

export type ServiceVirements = ReturnType<typeof creerServiceVirements>;
