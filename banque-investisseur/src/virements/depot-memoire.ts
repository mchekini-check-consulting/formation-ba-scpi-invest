import type { DepotVirements, VirementEmis } from './service.js';

// Dépôt des virements en mémoire, même comportement que depotVirements (base) : pour les
// tests unitaires, sans PostgreSQL
export function depotMemoire(maintenant = () => new Date()): DepotVirements {
  const lignes: VirementEmis[] = []; // plus récent d'abord
  return {
    async enregistrer(virement) {
      if (lignes.some((l) => l.idMessage === virement.idMessage)) return;
      lignes.unshift({ ...virement, emisLe: maintenant().toISOString() });
    },
    liste: async () => [...lignes],
    async vider() {
      return lignes.splice(0).length;
    },
  };
}
