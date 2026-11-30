import { desc } from 'drizzle-orm';
import type { DepotVirements } from '../virements/service.js';
import type { Db } from './index.js';
import { virementEmis } from './schema.js';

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
