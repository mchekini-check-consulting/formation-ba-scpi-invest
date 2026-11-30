import type { DossierRecu } from '../kafka/boite.js';
import type { DecisionEnvoyee, DepotDecisions, MessageDecision } from '../kafka/decisions.js';
import type { DepotVirements, VirementRecu } from '../kafka/virements.js';

// Dépôt des décisions en mémoire, même comportement que depotDecisions (base) : pour les
// tests unitaires, sans PostgreSQL
export function depotDecisionsMemoire(maintenant = () => new Date()): DepotDecisions {
  // plus récente d'abord
  const lignes: { message: MessageDecision; dossier?: DossierRecu; envoyeeLe: Date }[] = [];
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
        (resultat[message.idDossier] ??= []).push({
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
    async vider() {
      return lignes.splice(0).length;
    },
  };
}
