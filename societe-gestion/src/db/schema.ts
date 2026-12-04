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
  unique,
} from 'drizzle-orm/pg-core';

// AN-46 : accusés de réception envoyés par la SCPI simulée à SCPI Invest (variante
// « normal » seulement), une ligne par envoi. La SCPI n'accepte ni ne refuse un dossier
// sans accusé envoyé ; sert aussi à la variante « doublon » (renvoi à l'identique du dernier
// accusé du dossier). Gardés en base : ils survivent à un redémarrage du simulateur.
// message = le message publié tel quel (aucune donnée de l'investisseur).
export const accuseEnvoye = pgTable(
  'accuse_envoye',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    idDossier: text('id_dossier').notNull(),
    idMessage: text('id_message').notNull().unique(),
    message: jsonb('message').notNull(),
    envoyeLe: timestamp('envoye_le', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('accuse_envoye_id_dossier_idx').on(t.idDossier)],
);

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
    // US-18, outil de test : date de jouissance imposée à l'acceptation (vide : calculée)
    jouissanceImposee: date('jouissance_imposee', { mode: 'string' }),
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

// US-18 (SCPI-266) : prélèvements de versement programmé envoyés par la SCPI simulée à
// SCPI Invest (effectué, rejeté), une ligne par envoi. Sert à l'écran de test (historique,
// prochaine échéance = échéance n° <nombre d'envois>), à la variante « doublon » et, pour
// les effectués, au registre des parts détenues (revenus). Doublons et messages invalides
// envoyés ne sont pas enregistrés. Aucune donnée de l'investisseur (ni IBAN ni KYC).
export const prelevementEnvoye = pgTable(
  'prelevement_envoye',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    idVersement: text('id_versement').notNull(),
    idMessage: text('id_message').notNull().unique(),
    resultat: text('resultat').notNull(), // EFFECTUE | REJETE
    datePrelevement: date('date_prelevement', { mode: 'string' }).notNull(),
    montant: numeric('montant', { precision: 14, scale: 2, mode: 'number' }).notNull(),
    codeScpi: text('code_scpi').notNull(),
    // EFFECTUE seulement
    referencePrelevement: text('reference_prelevement').unique(),
    nombreParts: integer('nombre_parts'),
    dateJouissance: date('date_jouissance', { mode: 'string' }),
    // REJETE seulement (vide : motif non communiqué)
    libelleMotif: text('libelle_motif'),
    message: jsonb('message').notNull(),
    envoyeLe: timestamp('envoye_le', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('prelevement_envoye_id_versement_idx').on(t.idVersement)],
);

// US-18 (SCPI-266) : revenus versés par la SCPI simulée, une ligne par placement et par
// période (message publié sur scpi.revenus.distribution.v1). Une période n'est versée
// qu'une fois par placement (unique). Aucune donnée de l'investisseur.
export const revenuEnvoye = pgTable(
  'revenu_envoye',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    referencePaiement: text('reference_paiement').notNull(),
    codeScpi: text('code_scpi').notNull(),
    periodeDebut: text('periode_debut').notNull(), // AAAA-MM
    periodeFin: text('periode_fin').notNull(),
    montant: numeric('montant', { precision: 14, scale: 2, mode: 'number' }).notNull(),
    idMessage: text('id_message').notNull().unique(),
    message: jsonb('message').notNull(),
    envoyeLe: timestamp('envoye_le', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('revenu_envoye_reference_periode').on(t.referencePaiement, t.periodeDebut)],
);
