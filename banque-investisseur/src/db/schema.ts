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

// US-18 (SCPI-266) : mouvements sur le compte de l'investisseur, publiés par la SCPI simulée
// sur banque.mouvement.v1 : prélèvements de versement programmé (débit, effectué ou rejeté)
// et revenus versés (crédit). Une ligne par message ; id_message unique : le topic est relu
// depuis le début à chaque démarrage, un mouvement n'est gardé qu'une fois.
export const mouvementRecu = pgTable('mouvement_recu', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  idMessage: text('id_message').notNull().unique(),
  sens: text('sens').notNull(),
  nature: text('nature').notNull(),
  statut: text('statut').notNull(),
  emetteur: text('emetteur').notNull(),
  montant: numeric('montant', { precision: 14, scale: 2, mode: 'number' }).notNull(),
  date: date('date', { mode: 'string' }).notNull(),
  libelle: text('libelle').notNull(),
  motif: text('motif'),
  recuLe: timestamp('recu_le', { withTimezone: true }).notNull().defaultNow(),
});
