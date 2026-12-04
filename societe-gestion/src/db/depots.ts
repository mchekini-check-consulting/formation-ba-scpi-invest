import { and, count, desc, eq, isNotNull } from 'drizzle-orm';
import type { AccuseEnvoye, DepotAccuses, MessageAccuse } from '../kafka/accuses.js';
import type { DecisionEnvoyee, DepotDecisions, MessageDecision } from '../kafka/decisions.js';
import type { DepotPrelevements, MessagePrelevement } from '../kafka/prelevements.js';
import type { DepotRevenus, MessageDistribution } from '../kafka/revenus.js';
import type { DepotVirements, StatutVirement } from '../kafka/virements.js';
import { versPrelevementEnvoye, versRevenuEnvoye } from './depot-memoire.js';
import type { Db } from './index.js';
import {
  accuseEnvoye,
  decisionEnvoyee,
  prelevementEnvoye,
  revenuEnvoye,
  virementRecu,
} from './schema.js';

// US-15 : virements affichés dans l'écran de test, les plus récents
export const MAX_VIREMENTS = 200;

// US-15 : virements reçus sur le compte de la SCPI simulée
export function depotVirements(db: Db): DepotVirements {
  return {
    async dejaRecu(idMessage) {
      const lignes = await db
        .select({ id: virementRecu.id })
        .from(virementRecu)
        .where(eq(virementRecu.idMessage, idMessage))
        .limit(1);
      return lignes.length > 0;
    },
    async referencePayee(reference) {
      const lignes = await db
        .select({ id: virementRecu.id })
        .from(virementRecu)
        .where(
          and(eq(virementRecu.referenceVirement, reference), eq(virementRecu.statut, 'rapproche')),
        )
        .limit(1);
      return lignes.length > 0;
    },
    async enregistrer(virement) {
      await db.insert(virementRecu).values(virement).onConflictDoNothing();
    },
    async liste() {
      const lignes = await db
        .select()
        .from(virementRecu)
        .orderBy(desc(virementRecu.recuLe), desc(virementRecu.id))
        .limit(MAX_VIREMENTS);
      return lignes.map(({ id: _id, ...l }) => ({
        ...l,
        statut: l.statut as StatutVirement,
        recuLe: l.recuLe.toISOString(),
      }));
    },
    async rapproches() {
      const lignes = await db
        .select({
          idDossier: virementRecu.idDossier,
          referenceVirement: virementRecu.referenceVirement,
          dateJouissance: virementRecu.dateJouissance,
        })
        .from(virementRecu)
        .where(eq(virementRecu.statut, 'rapproche'));
      return lignes.flatMap((l) =>
        l.idDossier && l.referenceVirement && l.dateJouissance
          ? [
              {
                idDossier: l.idDossier,
                referenceVirement: l.referenceVirement,
                dateJouissance: l.dateJouissance,
              },
            ]
          : [],
      );
    },
    async vider() {
      return (await db.delete(virementRecu).returning({ id: virementRecu.id })).length;
    },
  };
}

// AN-46 : accusés affichés dans l'écran de test, les plus récents
export const MAX_ACCUSES = 500;

// AN-46 : accusés de réception envoyés par la SCPI simulée (variante normal)
export function depotAccuses(db: Db): DepotAccuses {
  return {
    async enregistrer(message) {
      await db
        .insert(accuseEnvoye)
        .values({ idDossier: message.idDossier, idMessage: message.idMessage, message })
        .onConflictDoNothing();
    },
    async dernier(idDossier) {
      const [ligne] = await db
        .select({ message: accuseEnvoye.message })
        .from(accuseEnvoye)
        .where(eq(accuseEnvoye.idDossier, idDossier))
        .orderBy(desc(accuseEnvoye.envoyeLe), desc(accuseEnvoye.id))
        .limit(1);
      return (ligne?.message as MessageAccuse | undefined) ?? null;
    },
    async parDossier() {
      const lignes = await db
        .select()
        .from(accuseEnvoye)
        .orderBy(desc(accuseEnvoye.envoyeLe), desc(accuseEnvoye.id))
        .limit(MAX_ACCUSES);
      const resultat: Record<string, AccuseEnvoye> = {};
      for (const l of lignes) {
        resultat[l.idDossier] ??= {
          idMessage: l.idMessage,
          dateReception: (l.message as MessageAccuse).dateReception ?? null,
          envoyeLe: l.envoyeLe.toISOString(),
        };
      }
      return resultat;
    },
    async vider() {
      return (await db.delete(accuseEnvoye).returning({ id: accuseEnvoye.id })).length;
    },
  };
}

// Décisions affichées dans l'écran de test : les plus récentes (outil de démonstration,
// quelques dizaines de dossiers)
export const MAX_DECISIONS = 500;

// US-14 (SCPI-262) : décisions envoyées par la SCPI simulée
export function depotDecisions(db: Db): DepotDecisions {
  return {
    async vider() {
      return (await db.delete(decisionEnvoyee).returning({ id: decisionEnvoyee.id })).length;
    },
    async enregistrer(message, dossier) {
      await db
        .insert(decisionEnvoyee)
        .values({
          idDossier: message.idDossier,
          idMessage: message.idMessage,
          decision: message.decision ?? '',
          libelleMotif: message.libelleMotif ?? null,
          message,
          referenceVirement: message.referenceVirement ?? null,
          codeScpi: dossier?.codeScpi ?? null,
          montantAttendu: dossier?.montant ?? null,
          delaiJouissance: dossier?.delaiJouissance ?? null,
          jouissanceImposee: dossier?.jouissanceImposee ?? null,
        })
        .onConflictDoNothing();
    },
    async referencePrise(reference) {
      const lignes = await db
        .select({ id: decisionEnvoyee.id })
        .from(decisionEnvoyee)
        .where(eq(decisionEnvoyee.referenceVirement, reference))
        .limit(1);
      return lignes.length > 0;
    },
    async attendu(reference) {
      const [ligne] = await db
        .select({
          idDossier: decisionEnvoyee.idDossier,
          codeScpi: decisionEnvoyee.codeScpi,
          montant: decisionEnvoyee.montantAttendu,
          delaiJouissance: decisionEnvoyee.delaiJouissance,
          jouissanceImposee: decisionEnvoyee.jouissanceImposee,
        })
        .from(decisionEnvoyee)
        .where(eq(decisionEnvoyee.referenceVirement, reference))
        .limit(1);
      if (!ligne?.codeScpi || ligne.montant === null) return null;
      return { ...ligne, codeScpi: ligne.codeScpi, montant: ligne.montant };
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
        const liste = resultat[l.idDossier] ?? [];
        resultat[l.idDossier] = liste;
        liste.push({
          idMessage: l.idMessage,
          decision: l.decision as DecisionEnvoyee['decision'],
          libelleMotif: l.libelleMotif,
          referenceVirement: l.referenceVirement,
          envoyeeLe: l.envoyeeLe.toISOString(),
        });
      }
      return resultat;
    },
  };
}

// US-18 : prélèvements affichés dans l'écran de test, les plus récents
export const MAX_PRELEVEMENTS = 500;

// US-18 (SCPI-266) : prélèvements de versement programmé envoyés par la SCPI simulée
export function depotPrelevements(db: Db): DepotPrelevements {
  return {
    async enregistrer(message, codeScpi) {
      await db
        .insert(prelevementEnvoye)
        .values({
          idVersement: message.idVersement,
          idMessage: message.idMessage,
          resultat: message.resultat ?? 'REJETE',
          datePrelevement: message.datePrelevement,
          montant: message.montant,
          codeScpi,
          referencePrelevement: message.referencePrelevement ?? null,
          nombreParts: message.nombreParts ?? null,
          dateJouissance: message.dateJouissance ?? null,
          libelleMotif: message.libelleMotif ?? null,
          message,
        })
        .onConflictDoNothing();
    },
    async nombre(idVersement) {
      const [{ n }] = await db
        .select({ n: count() })
        .from(prelevementEnvoye)
        .where(eq(prelevementEnvoye.idVersement, idVersement));
      return n;
    },
    async dernier(idVersement) {
      const [ligne] = await db
        .select({ message: prelevementEnvoye.message })
        .from(prelevementEnvoye)
        .where(eq(prelevementEnvoye.idVersement, idVersement))
        .orderBy(desc(prelevementEnvoye.envoyeLe), desc(prelevementEnvoye.id))
        .limit(1);
      return (ligne?.message as MessagePrelevement | undefined) ?? null;
    },
    async referencePrise(reference) {
      const lignes = await db
        .select({ id: prelevementEnvoye.id })
        .from(prelevementEnvoye)
        .where(eq(prelevementEnvoye.referencePrelevement, reference))
        .limit(1);
      return lignes.length > 0;
    },
    async parVersement() {
      const lignes = await db
        .select({ message: prelevementEnvoye.message, envoyeLe: prelevementEnvoye.envoyeLe })
        .from(prelevementEnvoye)
        .orderBy(desc(prelevementEnvoye.envoyeLe), desc(prelevementEnvoye.id))
        .limit(MAX_PRELEVEMENTS);
      const resultat: Record<string, ReturnType<typeof versPrelevementEnvoye>[]> = {};
      for (const { message, envoyeLe } of lignes) {
        const m = message as MessagePrelevement;
        const liste = resultat[m.idVersement] ?? [];
        liste.push(versPrelevementEnvoye(m, envoyeLe));
        resultat[m.idVersement] = liste;
      }
      return resultat;
    },
    async effectues() {
      const lignes = await db
        .select({
          idVersement: prelevementEnvoye.idVersement,
          referencePrelevement: prelevementEnvoye.referencePrelevement,
          codeScpi: prelevementEnvoye.codeScpi,
          nombreParts: prelevementEnvoye.nombreParts,
          dateJouissance: prelevementEnvoye.dateJouissance,
        })
        .from(prelevementEnvoye)
        .where(
          and(
            eq(prelevementEnvoye.resultat, 'EFFECTUE'),
            isNotNull(prelevementEnvoye.referencePrelevement),
          ),
        );
      return lignes.flatMap((l) =>
        l.referencePrelevement && l.nombreParts && l.dateJouissance
          ? [
              {
                idVersement: l.idVersement,
                referencePrelevement: l.referencePrelevement,
                codeScpi: l.codeScpi,
                nombreParts: l.nombreParts,
                dateJouissance: l.dateJouissance,
              },
            ]
          : [],
      );
    },
    async vider() {
      return (await db.delete(prelevementEnvoye).returning({ id: prelevementEnvoye.id })).length;
    },
  };
}

// US-18 : revenus versés affichés dans l'écran de test, les plus récents
export const MAX_REVENUS = 500;

// US-18 (SCPI-266) : revenus versés par la SCPI simulée
export function depotRevenus(db: Db): DepotRevenus {
  return {
    async enregistrer(message) {
      await db
        .insert(revenuEnvoye)
        .values({
          referencePaiement: message.referencePaiement ?? '',
          codeScpi: message.codeSCPI,
          periodeDebut: message.periodeDebut,
          periodeFin: message.periodeFin,
          montant: message.montant,
          idMessage: message.idMessage,
          message,
        })
        .onConflictDoNothing();
    },
    async dejaVerses(codeScpi) {
      return db
        .select({
          referencePaiement: revenuEnvoye.referencePaiement,
          periodeDebut: revenuEnvoye.periodeDebut,
          periodeFin: revenuEnvoye.periodeFin,
        })
        .from(revenuEnvoye)
        .where(eq(revenuEnvoye.codeScpi, codeScpi));
    },
    async dernier() {
      const [ligne] = await db
        .select({ message: revenuEnvoye.message })
        .from(revenuEnvoye)
        .orderBy(desc(revenuEnvoye.envoyeLe), desc(revenuEnvoye.id))
        .limit(1);
      return (ligne?.message as MessageDistribution | undefined) ?? null;
    },
    async liste() {
      const lignes = await db
        .select({ message: revenuEnvoye.message, envoyeLe: revenuEnvoye.envoyeLe })
        .from(revenuEnvoye)
        .orderBy(desc(revenuEnvoye.envoyeLe), desc(revenuEnvoye.id))
        .limit(MAX_REVENUS);
      return lignes.map((l) => versRevenuEnvoye(l.message as MessageDistribution, l.envoyeLe));
    },
    async vider() {
      return (await db.delete(revenuEnvoye).returning({ id: revenuEnvoye.id })).length;
    },
  };
}
