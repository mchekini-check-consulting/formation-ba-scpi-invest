import { desc, eq } from 'drizzle-orm';
import type { DecisionEnvoyee, DepotDecisions, MessageDecision } from '../kafka/decisions.js';
import type { Db } from './index.js';
import { decisionEnvoyee } from './schema.js';

// Décisions affichées dans l'écran de test : les plus récentes (outil de démonstration,
// quelques dizaines de dossiers)
export const MAX_DECISIONS = 500;

// US-14 (SCPI-262) : décisions envoyées par la SCPI simulée
export function depotDecisions(db: Db): DepotDecisions {
  return {
    async enregistrer(message) {
      await db
        .insert(decisionEnvoyee)
        .values({
          idDossier: message.idDossier,
          idMessage: message.idMessage,
          decision: message.decision ?? '',
          libelleMotif: message.libelleMotif ?? null,
          message,
        })
        .onConflictDoNothing();
    },
    async derniere(idDossier) {
      const [ligne] = await db
        .select({ message: decisionEnvoyee.message })
        .from(decisionEnvoyee)
        .where(eq(decisionEnvoyee.idDossier, idDossier))
        .orderBy(desc(decisionEnvoyee.envoyeeLe), desc(decisionEnvoyee.id))
        .limit(1);
      return (ligne?.message as MessageDecision | undefined) ?? null;
    },
    async parDossier() {
      const lignes = await db
        .select()
        .from(decisionEnvoyee)
        .orderBy(desc(decisionEnvoyee.envoyeeLe), desc(decisionEnvoyee.id))
        .limit(MAX_DECISIONS);
      const resultat: Record<string, DecisionEnvoyee[]> = {};
      for (const l of lignes) {
        (resultat[l.idDossier] ??= []).push({
          idMessage: l.idMessage,
          decision: l.decision as DecisionEnvoyee['decision'],
          libelleMotif: l.libelleMotif,
          envoyeeLe: l.envoyeeLe.toISOString(),
        });
      }
      return resultat;
    },
  };
}
