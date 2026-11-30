import type { DecisionEnvoyee, DepotDecisions, MessageDecision } from '../kafka/decisions.js';

// Dépôt des décisions en mémoire, même comportement que depotDecisions (base) : pour les
// tests unitaires, sans PostgreSQL
export function depotDecisionsMemoire(maintenant = () => new Date()): DepotDecisions {
  const lignes: { message: MessageDecision; envoyeeLe: Date }[] = []; // plus récente d'abord
  return {
    async enregistrer(message) {
      if (lignes.some((l) => l.message.idMessage === message.idMessage)) return;
      lignes.unshift({ message, envoyeeLe: maintenant() });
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
          envoyeeLe: envoyeeLe.toISOString(),
        });
      }
      return resultat;
    },
  };
}
