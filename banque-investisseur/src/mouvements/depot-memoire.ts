import type { DepotMouvements, MouvementRecu } from './service.js';

// Dépôt des mouvements en mémoire, même comportement que depotMouvements (base) : pour les
// tests unitaires, sans PostgreSQL
export function depotMouvementsMemoire(maintenant = () => new Date()): DepotMouvements {
  const lignes: MouvementRecu[] = []; // plus récent d'abord
  return {
    async enregistrer(mouvement) {
      if (lignes.some((l) => l.idMessage === mouvement.idMessage)) return false;
      lignes.unshift({ ...mouvement, recuLe: maintenant().toISOString() });
      return true;
    },
    liste: async () => [...lignes],
    async vider() {
      return lignes.splice(0).length;
    },
  };
}
