import type { AccuseEnvoye, DepotAccuses, MessageAccuse } from '../kafka/accuses.js';
import type { DossierRecu } from '../kafka/boite.js';
import type { DecisionEnvoyee, DepotDecisions, MessageDecision } from '../kafka/decisions.js';
import type {
  DepotPrelevements,
  MessagePrelevement,
  PrelevementEnvoye,
} from '../kafka/prelevements.js';
import type { DepotRevenus, MessageDistribution, RevenuEnvoye } from '../kafka/revenus.js';
import type { DepotVirements, VirementRecu } from '../kafka/virements.js';

// AN-46 : dépôt des accusés en mémoire, même comportement que depotAccuses (base) : pour
// les tests unitaires, sans PostgreSQL
export function depotAccusesMemoire(maintenant = () => new Date()): DepotAccuses {
  // plus récent d'abord
  const lignes: { message: MessageAccuse; envoyeLe: Date }[] = [];
  return {
    async enregistrer(message) {
      if (lignes.some((l) => l.message.idMessage === message.idMessage)) return;
      lignes.unshift({ message, envoyeLe: maintenant() });
    },
    async dernier(idDossier) {
      return lignes.find((l) => l.message.idDossier === idDossier)?.message ?? null;
    },
    async parDossier() {
      const resultat: Record<string, AccuseEnvoye> = {};
      for (const { message, envoyeLe } of lignes) {
        resultat[message.idDossier] ??= {
          idMessage: message.idMessage,
          dateReception: message.dateReception ?? null,
          envoyeLe: envoyeLe.toISOString(),
        };
      }
      return resultat;
    },
    async vider() {
      return lignes.splice(0).length;
    },
  };
}

// Dépôt des décisions en mémoire, même comportement que depotDecisions (base) : pour les
// tests unitaires, sans PostgreSQL
export function depotDecisionsMemoire(maintenant = () => new Date()): DepotDecisions {
  // plus récente d'abord
  const lignes: {
    message: MessageDecision;
    dossier?: DossierRecu & { jouissanceImposee?: string };
    envoyeeLe: Date;
  }[] = [];
  const parReference = (reference: string) =>
    lignes.find((l) => l.message.referenceVirement === reference);
  return {
    async enregistrer(message, dossier) {
      if (lignes.some((l) => l.message.idMessage === message.idMessage)) return;
      lignes.unshift({ message, dossier, envoyeeLe: maintenant() });
    },
    async derniere(idDossier) {
      return lignes.find((l) => l.message.idDossier === idDossier)?.message ?? null;
    },
    async parDossier() {
      const resultat: Record<string, DecisionEnvoyee[]> = {};
      for (const { message, envoyeeLe } of lignes) {
        const liste = resultat[message.idDossier] ?? [];
        resultat[message.idDossier] = liste;
        liste.push({
          idMessage: message.idMessage,
          decision: message.decision ?? 'REFUSEE',
          libelleMotif: message.libelleMotif ?? null,
          referenceVirement: message.referenceVirement ?? null,
          envoyeeLe: envoyeeLe.toISOString(),
        });
      }
      return resultat;
    },
    async referencePrise(reference) {
      return parReference(reference) !== undefined;
    },
    async attendu(reference) {
      const ligne = parReference(reference);
      return ligne?.dossier ? { idDossier: ligne.message.idDossier, ...ligne.dossier } : null;
    },
    async vider() {
      return lignes.splice(0).length;
    },
  };
}

// Dépôt des virements reçus en mémoire, même comportement que depotVirements (base)
export function depotVirementsMemoire(maintenant = () => new Date()): DepotVirements {
  const lignes: VirementRecu[] = []; // plus récent d'abord
  return {
    async dejaRecu(idMessage) {
      return lignes.some((l) => l.idMessage === idMessage);
    },
    async referencePayee(reference) {
      return lignes.some((l) => l.statut === 'rapproche' && l.referenceVirement === reference);
    },
    async enregistrer(virement) {
      if (lignes.some((l) => l.idMessage === virement.idMessage)) return;
      lignes.unshift({ ...virement, recuLe: maintenant().toISOString() });
    },
    async liste() {
      return [...lignes];
    },
    async rapproches() {
      return lignes
        .filter((l) => l.statut === 'rapproche' && l.idDossier && l.referenceVirement)
        .map((l) => ({
          idDossier: l.idDossier!,
          referenceVirement: l.referenceVirement!,
          dateJouissance: l.dateJouissance!,
        }));
    },
    async vider() {
      return lignes.splice(0).length;
    },
  };
}

// US-18 : prélèvement envoyé, tel qu'affiché, à partir du message publié
export function versPrelevementEnvoye(
  message: MessagePrelevement,
  envoyeLe: Date,
): PrelevementEnvoye {
  return {
    idMessage: message.idMessage,
    resultat: message.resultat ?? 'REJETE',
    datePrelevement: message.datePrelevement,
    montant: message.montant,
    referencePrelevement: message.referencePrelevement ?? null,
    nombreParts: message.nombreParts ?? null,
    dateJouissance: message.dateJouissance ?? null,
    libelleMotif: message.libelleMotif ?? null,
    envoyeLe: envoyeLe.toISOString(),
  };
}

// Dépôt des prélèvements envoyés en mémoire, même comportement que depotPrelevements (base)
export function depotPrelevementsMemoire(maintenant = () => new Date()): DepotPrelevements {
  // plus récent d'abord
  const lignes: { message: MessagePrelevement; codeScpi: string; envoyeLe: Date }[] = [];
  const duVersement = (idVersement: string) =>
    lignes.filter((l) => l.message.idVersement === idVersement);
  return {
    async enregistrer(message, codeScpi) {
      if (lignes.some((l) => l.message.idMessage === message.idMessage)) return;
      lignes.unshift({ message, codeScpi, envoyeLe: maintenant() });
    },
    async nombre(idVersement) {
      return duVersement(idVersement).length;
    },
    async dernier(idVersement) {
      return duVersement(idVersement)[0]?.message ?? null;
    },
    async referencePrise(reference) {
      return lignes.some((l) => l.message.referencePrelevement === reference);
    },
    async parVersement() {
      const resultat: Record<string, PrelevementEnvoye[]> = {};
      for (const { message, envoyeLe } of lignes) {
        const liste = resultat[message.idVersement] ?? [];
        liste.push(versPrelevementEnvoye(message, envoyeLe));
        resultat[message.idVersement] = liste;
      }
      return resultat;
    },
    async effectues() {
      return lignes
        .filter((l) => l.message.resultat === 'EFFECTUE')
        .map(({ message, codeScpi }) => ({
          idVersement: message.idVersement,
          referencePrelevement: message.referencePrelevement!,
          codeScpi,
          nombreParts: message.nombreParts!,
          dateJouissance: message.dateJouissance!,
        }));
    },
    async vider() {
      return lignes.splice(0).length;
    },
  };
}

// US-18 : revenu versé, tel qu'affiché, à partir du message publié
export function versRevenuEnvoye(message: MessageDistribution, envoyeLe: Date): RevenuEnvoye {
  return {
    idMessage: message.idMessage,
    referencePaiement: message.referencePaiement ?? '',
    codeScpi: message.codeSCPI,
    periodeDebut: message.periodeDebut,
    periodeFin: message.periodeFin,
    montant: message.montant,
    envoyeLe: envoyeLe.toISOString(),
  };
}

// Dépôt des revenus versés en mémoire, même comportement que depotRevenus (base)
export function depotRevenusMemoire(maintenant = () => new Date()): DepotRevenus {
  const lignes: { message: MessageDistribution; envoyeLe: Date }[] = []; // plus récent d'abord
  return {
    async enregistrer(message) {
      const cle = `${message.referencePaiement}|${message.periodeDebut}`;
      if (
        lignes.some(
          (l) =>
            l.message.idMessage === message.idMessage ||
            `${l.message.referencePaiement}|${l.message.periodeDebut}` === cle,
        )
      ) {
        return;
      }
      lignes.unshift({ message, envoyeLe: maintenant() });
    },
    async dejaVerses(codeScpi) {
      return lignes
        .filter((l) => l.message.codeSCPI === codeScpi)
        .map(({ message: m }) => ({
          referencePaiement: m.referencePaiement ?? '',
          periodeDebut: m.periodeDebut,
          periodeFin: m.periodeFin,
        }));
    },
    async dernier() {
      return lignes[0]?.message ?? null;
    },
    async liste() {
      return lignes.map((l) => versRevenuEnvoye(l.message, l.envoyeLe));
    },
    async vider() {
      return lignes.splice(0).length;
    },
  };
}
