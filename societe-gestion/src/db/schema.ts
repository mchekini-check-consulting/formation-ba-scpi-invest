// Schéma Drizzle : une table par export (pgTable de drizzle-orm/pg-core). Après une
// modification : npm run db:generate -> nouveau fichier SQL dans drizzle/, appliqué au
// démarrage (skill nouvelle-fonctionnalite).
import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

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
    // US-15 : ce que la SCPI attend pour un dossier accepté (vides pour un refus) : la
    // référence de virement qu'elle a fixée, et, repris du dossier reçu (US-12), le code
    // SCPI, le montant à virer et le délai de jouissance en mois (null : non communiqué)
    referenceVirement: text('reference_virement').unique(),
    codeScpi: text('code_scpi'),
    montantAttendu: numeric('montant_attendu', { precision: 14, scale: 2, mode: 'number' }),
    delaiJouissance: integer('delai_jouissance'),
  },
  (t) => [index('decision_envoyee_id_dossier_idx').on(t.idDossier)],
);

// US-15 : virements reçus sur le compte de la SCPI (topic banque.virement.v1, publié par
// banque-investisseur), une ligne par virement, avec le résultat du rapprochement :
// - rapproche : bon bénéficiaire, référence connue dans le libellé, bon montant, dossier pas
//   encore payé -> paiement envoyé à SCPI Invest (id_dossier, date_jouissance remplis) ;
// - anomalie : motif_anomalie, rien n'est envoyé à SCPI Invest.
// id_message unique : le topic est relu depuis le début à chaque démarrage, un virement
// n'est traité qu'une fois. Ni nom ni compte de l'investisseur : seulement le bénéficiaire.
export const virementRecu = pgTable('virement_recu', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  idMessage: text('id_message').notNull().unique(),
  iban: text('iban'),
  bic: text('bic'),
  montant: numeric('montant', { precision: 14, scale: 2, mode: 'number' }),
  libelle: text('libelle'),
  dateVirement: date('date_virement', { mode: 'string' }),
  statut: text('statut').notNull(),
  motifAnomalie: text('motif_anomalie'),
  idDossier: text('id_dossier'),
  referenceVirement: text('reference_virement'),
  dateJouissance: date('date_jouissance', { mode: 'string' }),
  recuLe: timestamp('recu_le', { withTimezone: true }).notNull().defaultNow(),
});
