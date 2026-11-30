// Schéma Drizzle : une table par export (pgTable de drizzle-orm/pg-core). Après une
// modification : npm run db:generate -> nouveau fichier SQL dans drizzle/, appliqué au
// démarrage (skill nouvelle-fonctionnalite).
import { bigint, index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// US-14 (SCPI-262) : décisions envoyées par la SCPI simulée à SCPI Invest (acceptée,
// refusée), une ligne par envoi. Sert à l'écran de test (dossier déjà décidé) et à la
// variante « doublon » (renvoi à l'identique de la dernière décision du dossier). Les
// doublons et messages invalides envoyés ne sont pas enregistrés. message = le message
// publié tel quel (IBAN et BIC de la SCPI, aucune donnée de l'investisseur).
export const decisionEnvoyee = pgTable(
  'decision_envoyee',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    idDossier: text('id_dossier').notNull(),
    idMessage: text('id_message').notNull().unique(),
    decision: text('decision').notNull(),
    libelleMotif: text('libelle_motif'),
    message: jsonb('message').notNull(),
    envoyeeLe: timestamp('envoyee_le', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('decision_envoyee_id_dossier_idx').on(t.idDossier)],
);
