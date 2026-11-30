import { and, desc, eq } from 'drizzle-orm';
import type { DecisionEnvoyee, DepotDecisions, MessageDecision } from '../kafka/decisions.js';
import type { DepotVirements, StatutVirement } from '../kafka/virements.js';
import type { Db } from './index.js';
import { decisionEnvoyee, virementRecu } from './schema.js';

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
    async vider() {
      return (await db.delete(virementRecu).returning({ id: virementRecu.id })).length;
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
        })
        .from(decisionEnvoyee)
        .where(eq(decisionEnvoyee.referenceVirement, reference))
        .limit(1);
      if (!ligne || ligne.codeScpi === null || ligne.montant === null) return null;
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
        (resultat[l.idDossier] ??= []).push({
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
