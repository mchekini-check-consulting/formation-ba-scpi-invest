// Schéma Drizzle : une table par export (pgTable de drizzle-orm/pg-core). Après une
// modification : npm run db:generate -> nouveau fichier SQL dans drizzle/, appliqué au
// démarrage (skill nouvelle-fonctionnalite).
import { bigint, date, numeric, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// US-15 : virements émis depuis l'écran « Ma banque » (banque simulée de l'investisseur),
// une ligne par virement publié sur Kafka (banque.virement.v1) pour la SCPI bénéficiaire.
// Seulement le bénéficiaire (IBAN, BIC de la SCPI), le montant et le libellé : ni nom ni
// compte de l'investisseur.
export const virementEmis = pgTable('virement_emis', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  idMessage: text('id_message').notNull().unique(),
  ibanBeneficiaire: text('iban_beneficiaire').notNull(),
  bicBeneficiaire: text('bic_beneficiaire').notNull(),
  montant: numeric('montant', { precision: 14, scale: 2, mode: 'number' }).notNull(),
  libelle: text('libelle').notNull(),
  dateExecution: date('date_execution', { mode: 'string' }).notNull(),
  emisLe: timestamp('emis_le', { withTimezone: true }).notNull().defaultNow(),
});
