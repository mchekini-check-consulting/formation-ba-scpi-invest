import { desc } from 'drizzle-orm';
import type { DepotMouvements, Mouvement } from '../mouvements/service.js';
import type { DepotVirements } from '../virements/service.js';
import type { Db } from './index.js';
import { mouvementRecu, virementEmis } from './schema.js';

// Virements affichés dans l'écran « Ma banque » : les plus récents
export const MAX_VIREMENTS = 100;

// US-15 : virements émis par la banque simulée
export function depotVirements(db: Db): DepotVirements {
  return {
    async enregistrer(virement) {
      await db.insert(virementEmis).values(virement).onConflictDoNothing();
    },
    async liste() {
      const lignes = await db
        .select()
        .from(virementEmis)
        .orderBy(desc(virementEmis.emisLe), desc(virementEmis.id))
        .limit(MAX_VIREMENTS);
      return lignes.map(({ id: _id, emisLe, ...l }) => ({ ...l, emisLe: emisLe.toISOString() }));
    },
    async vider() {
      return (await db.delete(virementEmis).returning({ id: virementEmis.id })).length;
    },
  };
}

// Mouvements affichés dans l'écran « Ma banque » : les plus récents
export const MAX_MOUVEMENTS = 200;

// US-18 : prélèvements et revenus reçus sur le compte (publiés par la SCPI simulée)
export function depotMouvements(db: Db): DepotMouvements {
  return {
    async enregistrer(mouvement) {
      const lignes = await db
        .insert(mouvementRecu)
        .values(mouvement)
        .onConflictDoNothing()
        .returning({ id: mouvementRecu.id });
      return lignes.length > 0;
    },
    async liste() {
      const lignes = await db
        .select()
        .from(mouvementRecu)
        .orderBy(desc(mouvementRecu.recuLe), desc(mouvementRecu.id))
        .limit(MAX_MOUVEMENTS);
      return lignes.map(({ id: _id, recuLe, ...l }) => ({
        ...l,
        sens: l.sens as Mouvement['sens'],
        nature: l.nature as Mouvement['nature'],
        statut: l.statut as Mouvement['statut'],
        recuLe: recuLe.toISOString(),
      }));
    },
    async vider() {
      return (await db.delete(mouvementRecu).returning({ id: mouvementRecu.id })).length;
    },
  };
}
