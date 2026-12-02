// Boîte de réception de la société de gestion : les messages lus sur le topic des
// dossiers, gardés en mémoire (rien en base pour l'instant), du plus récent au plus ancien.
// Le topic est relu depuis le début à chaque démarrage (ecoute.ts) : la boîte ne garde
// qu'une fois chaque message (même partition et même offset).
// Contenu des messages (KYC de l'investisseur) : jamais dans les logs.
export const MAX_MESSAGES = 500;

// Message tel que lu dans Kafka (clé et valeur en texte)
export type Enregistrement = {
  partition: number;
  offset: bigint | number | string;
  cle?: string | null;
  valeur?: string | null;
  horodatage?: bigint | number | null; // millisecondes, posé par Kafka à la réception
};

export type MessageRecu = {
  partition: number;
  offset: string;
  cle: string | null;
  recuLe: string | null;
  // idMessage déjà reçu dans un message précédent : la SCPI l'ignorerait (règle C3)
  doublon: boolean;
  // valeur qui n'est pas un objet JSON : gardée telle quelle dans « brut »
  invalide: boolean;
  message: Record<string, unknown> | null;
  brut?: string;
};

export type Compteurs = { lus: number; doublons: number; invalides: number };

// US-15 : ce que la SCPI reprend d'un dossier reçu pour l'accepter (référence de virement,
// montant attendu, date de jouissance au paiement). delaiJouissance : null si le message
// ne le contient pas (dossier transmis avant US-15, ou SCPI sans délai au catalogue).
export type DossierRecu = { codeScpi: string; montant: number; delaiJouissance: number | null };

// US-18 : ce que la SCPI reprend d'un dossier reçu pour verser ses revenus : parts, type de
// propriété et durée du démembrement (années ; null en pleine propriété ou si absente)
export type TypeInvestissement = 'PLEINE_PROPRIETE' | 'NUE_PROPRIETE' | 'USUFRUIT';
export type DetailDossier = {
  codeScpi: string;
  nomScpi: string | null; // nomSCPI du message (absent avant le 02/12/2026)
  nombreParts: number;
  type: TypeInvestissement;
  dureeDemembrement: number | null;
};
const TYPES: readonly string[] = ['PLEINE_PROPRIETE', 'NUE_PROPRIETE', 'USUFRUIT'];

// US-18 : ce que la SCPI reprend d'un mandat de versement programmé reçu (US-17) pour
// prélever : montant de chaque échéance, calendrier, délai de jouissance (null si absent :
// mandat transmis avant US-18, ou SCPI sans délai au catalogue).
export type MandatRecu = {
  idVersement: string;
  codeScpi: string;
  nomScpi: string | null; // nomSCPI du message (absent avant le 02/12/2026)
  nombreParts: number;
  prixPart: number;
  montant: number;
  intervalleMois: number;
  datePremierPrelevement: string; // AAAA-MM-JJ
  delaiJouissance: number | null;
};

const entierPositif = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function lireMandat(message: Record<string, unknown>): MandatRecu | null {
  const { idVersement, codeSCPI, nomSCPI, nombreParts, prixPart, montant, intervalleMois } =
    message;
  const { datePremierPrelevement, delaiJouissance } = message;
  if (typeof idVersement !== 'string' || typeof codeSCPI !== 'string') return null;
  if (!entierPositif(nombreParts) || !entierPositif(intervalleMois)) return null;
  if (typeof prixPart !== 'number' || typeof montant !== 'number') return null;
  if (typeof datePremierPrelevement !== 'string' || !DATE.test(datePremierPrelevement)) {
    return null;
  }
  return {
    idVersement,
    codeScpi: codeSCPI,
    nomScpi: typeof nomSCPI === 'string' && nomSCPI.trim() ? nomSCPI : null,
    nombreParts,
    prixPart,
    montant,
    intervalleMois,
    datePremierPrelevement,
    delaiJouissance:
      Number.isInteger(delaiJouissance) && (delaiJouissance as number) >= 0
        ? (delaiJouissance as number)
        : null,
  };
}

function lireJson(valeur: string | null | undefined): Record<string, unknown> | null {
  try {
    const json: unknown = JSON.parse(valeur ?? '');
    return json !== null && typeof json === 'object' && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function creerBoite(max = MAX_MESSAGES) {
  const messages: MessageRecu[] = []; // plus récent d'abord
  const positions = new Set<string>();
  const idsMessage = new Set<string>();
  const compteurs: Compteurs = { lus: 0, doublons: 0, invalides: 0 };

  return {
    ajouter(e: Enregistrement): void {
      const position = `${e.partition}-${e.offset}`;
      if (positions.has(position)) return; // relu après une reprise
      positions.add(position);

      const message = lireJson(e.valeur);
      const idMessage = typeof message?.idMessage === 'string' ? message.idMessage : null;
      const doublon = idMessage !== null && idsMessage.has(idMessage);
      if (idMessage) idsMessage.add(idMessage);

      compteurs.lus++;
      if (doublon) compteurs.doublons++;
      if (!message) compteurs.invalides++;

      messages.unshift({
        partition: e.partition,
        offset: String(e.offset),
        cle: e.cle ?? null,
        recuLe:
          e.horodatage === null || e.horodatage === undefined
            ? null
            : new Date(Number(e.horodatage)).toISOString(),
        doublon,
        invalide: !message,
        message,
        ...(message ? {} : { brut: e.valeur ?? '' }),
      });
      if (messages.length > max) messages.pop();
    },
    liste: (): MessageRecu[] => [...messages],
    // Dossier le plus récent reçu sous ce numéro (doublons et messages incomplets ignorés)
    dossier(idDossier: string): DossierRecu | null {
      for (const { message, doublon } of messages) {
        if (doublon || message?.idDossier !== idDossier) continue;
        const { codeSCPI, montant, delaiJouissance } = message;
        if (typeof codeSCPI !== 'string' || typeof montant !== 'number') continue;
        return {
          codeScpi: codeSCPI,
          montant,
          delaiJouissance:
            Number.isInteger(delaiJouissance) && (delaiJouissance as number) >= 0
              ? (delaiJouissance as number)
              : null,
        };
      }
      return null;
    },
    // US-18 : détail du dossier le plus récent reçu sous ce numéro, pour les revenus
    detail(idDossier: string): DetailDossier | null {
      for (const { message, doublon } of messages) {
        if (doublon || message?.idDossier !== idDossier) continue;
        const { codeSCPI, nomSCPI, nombreParts, typeInvestissement, dureeDemembrement } = message;
        if (typeof codeSCPI !== 'string' || !entierPositif(nombreParts)) continue;
        if (typeof typeInvestissement !== 'string' || !TYPES.includes(typeInvestissement)) continue;
        return {
          codeScpi: codeSCPI,
          nomScpi: typeof nomSCPI === 'string' && nomSCPI.trim() ? nomSCPI : null,
          nombreParts,
          type: typeInvestissement as TypeInvestissement,
          dureeDemembrement: entierPositif(dureeDemembrement) ? dureeDemembrement : null,
        };
      }
      return null;
    },
    // US-18 : mandat le plus récent reçu sous ce numéro (doublons et messages incomplets
    // ignorés), pour une boîte qui lit le topic des mandats
    mandat(idVersement: string): MandatRecu | null {
      for (const { message, doublon } of messages) {
        if (doublon || !message || message.idVersement !== idVersement) continue;
        const mandat = lireMandat(message);
        if (mandat) return mandat;
      }
      return null;
    },
    // US-18 : tous les mandats lisibles, un par versement (le plus récent)
    mandats(): MandatRecu[] {
      const vus = new Set<string>();
      const resultat: MandatRecu[] = [];
      for (const { message, doublon } of messages) {
        const mandat = !doublon && message ? lireMandat(message) : null;
        if (!mandat || vus.has(mandat.idVersement)) continue;
        vus.add(mandat.idVersement);
        resultat.push(mandat);
      }
      return resultat;
    },
    compteurs: (): Compteurs => ({ ...compteurs }),
    // Remise à zéro des données de test : boîte vide, renvoie le nombre de messages retirés
    vider(): number {
      const n = messages.length;
      messages.length = 0;
      positions.clear();
      idsMessage.clear();
      Object.assign(compteurs, { lus: 0, doublons: 0, invalides: 0 });
      return n;
    },
  };
}

export type Boite = ReturnType<typeof creerBoite>;
