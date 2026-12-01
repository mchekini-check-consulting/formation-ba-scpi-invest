import { detaillerAction } from '../logging/logger.js';
import { loggable } from '../logging/service.js';

// US-21 « Voir mes versements programmés dans mon portefeuille » (SCPI-268), bloc « Mes
// versements programmés » de l'écran « Mon portefeuille » : les versements programmés de
// l'investisseur connecté (table versement_programme, US-17).
//   Règle 1 : une ligne par versement : SCPI, nombre de parts et montant par échéance,
//     intervalle, prochaine échéance, cumul versé, statut ; si le dernier prélèvement a été
//     rejeté (US-18), sa date et son motif.
//   Règle 2 : liste vide si l'investisseur n'en a aucun (l'écran cache alors le bloc).
// Ordre : prochaine échéance la plus proche d'abord (puis le plus ancien versement).
// Un investisseur ne voit que ses propres versements (EN-02 règle 3, assuré par le dépôt).
// Données personnelles (IBAN, montants, noms) : jamais dans les logs.

export type LigneVersement = {
  id: number;
  scpiId: number;
  scpiNom: string;
  nombreParts: number;
  montant: number;
  intervalleMois: number;
  prochaineEcheanceLe: string; // AAAA-MM-JJ
  cumulVerse: number;
  statut: 'actif';
  dernierPrelevementLe: string | null; // AAAA-MM-JJ
  dernierPrelevementResultat: 'effectue' | 'rejete' | null;
  dernierPrelevementMotif: string | null;
};

export type DernierRejet = { le: string; motif: string };

export type VersementPortefeuille = {
  id: number;
  scpiId: number;
  scpiNom: string;
  nombreParts: number;
  montant: number;
  intervalleMois: number;
  prochaineEcheanceLe: string;
  cumulVerse: number;
  statut: 'actif';
  // Renseigné seulement si le dernier prélèvement a été rejeté (US-18)
  dernierRejet: DernierRejet | null;
};

export type VersementsPortefeuille = { versements: VersementPortefeuille[] };

export type DepotVersementsPortefeuille = {
  // Tous les versements programmés de cet investisseur (et seulement les siens)
  versements(utilisateurId: string): Promise<LigneVersement[]>;
};

// US-18 règle 5 : rejet sans libellé de la SCPI
export const MOTIF_NON_COMMUNIQUE = 'Motif non communiqué par la SCPI';

function dernierRejet(ligne: LigneVersement): DernierRejet | null {
  if (ligne.dernierPrelevementResultat !== 'rejete' || !ligne.dernierPrelevementLe) return null;
  return {
    le: ligne.dernierPrelevementLe,
    motif: ligne.dernierPrelevementMotif?.trim() || MOTIF_NON_COMMUNIQUE,
  };
}

const prochaineEcheanceDAbord = (a: LigneVersement, b: LigneVersement) =>
  a.prochaineEcheanceLe.localeCompare(b.prochaineEcheanceLe) || a.id - b.id;

export function presenter(lignes: LigneVersement[]): VersementsPortefeuille {
  return {
    versements: [...lignes].sort(prochaineEcheanceDAbord).map((ligne) => ({
      id: ligne.id,
      scpiId: ligne.scpiId,
      scpiNom: ligne.scpiNom,
      nombreParts: ligne.nombreParts,
      montant: ligne.montant,
      intervalleMois: ligne.intervalleMois,
      prochaineEcheanceLe: ligne.prochaineEcheanceLe,
      cumulVerse: ligne.cumulVerse,
      statut: ligne.statut,
      dernierRejet: dernierRejet(ligne),
    })),
  };
}

// Couche service des versements du portefeuille (US-21)
export function creerVersementsPortefeuilleService(depot: DepotVersementsPortefeuille) {
  async function listerVersements(utilisateurId: string): Promise<VersementsPortefeuille> {
    const resultat = presenter(await depot.versements(utilisateurId));
    // Logs métier : comptages seulement, jamais les montants ni les noms de SCPI
    detaillerAction({
      nombreVersements: resultat.versements.length,
      nombreRejets: resultat.versements.filter((v) => v.dernierRejet).length,
    });
    return resultat;
  }

  return loggable('VersementsPortefeuilleService', { listerVersements });
}

export type VersementsPortefeuilleService = ReturnType<typeof creerVersementsPortefeuilleService>;
