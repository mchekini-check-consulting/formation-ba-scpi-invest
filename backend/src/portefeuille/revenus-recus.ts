import { numeroDossier } from '../demandes/service.js';
import { detaillerAction } from '../logging/logger.js';
import { loggable } from '../logging/service.js';

// US-18 (SCPI-266), bloc « Revenus reçus » de l'écran « Mon portefeuille » : les revenus
// réellement versés par les SCPI à l'investisseur connecté (table revenu_recu). L'écran en
// tire aussi le « versé » de US-19 et US-23 (décision du référent, 09/12/2026, qui remplace
// celle du 02/12/2026) ; l'acquis de ces deux blocs reste estimé.
//   - une ligne par versement : date, SCPI, période, dossier, parts, montant ;
//   - du plus récent au plus ancien (date de versement, puis le dernier reçu) ;
//   - total de tous les revenus reçus ; liste vide si aucun (l'écran cache alors le bloc).
// Un investisseur ne voit que ses propres revenus (assuré par le dépôt).
// Montants et noms de SCPI : jamais dans les logs.

export type LigneRevenu = {
  id: number;
  scpiNom: string;
  dossierId: number;
  dossierDemandeLe: Date;
  periodeDebut: string; // AAAA-MM
  periodeFin: string; // AAAA-MM
  nombreParts: number;
  montant: number;
  verseLe: string; // AAAA-MM-JJ
};

export type RevenuRecu = {
  id: number;
  scpiNom: string;
  numeroDossier: string;
  periodeDebut: string;
  periodeFin: string;
  nombreParts: number;
  montant: number;
  verseLe: string;
};

export type RevenusRecus = { revenus: RevenuRecu[]; total: number };

export type DepotRevenusRecus = {
  // Tous les revenus reçus par cet investisseur (et seulement les siens)
  revenus(utilisateurId: string): Promise<LigneRevenu[]>;
};

const arrondi = (montant: number) => Math.round(montant * 100) / 100;

const plusRecentDAbord = (a: LigneRevenu, b: LigneRevenu) =>
  b.verseLe.localeCompare(a.verseLe) || b.id - a.id;

export function presenterRevenus(lignes: LigneRevenu[]): RevenusRecus {
  const revenus = [...lignes].sort(plusRecentDAbord).map((l) => ({
    id: l.id,
    scpiNom: l.scpiNom,
    numeroDossier: numeroDossier(l.dossierId, l.dossierDemandeLe),
    periodeDebut: l.periodeDebut,
    periodeFin: l.periodeFin,
    nombreParts: l.nombreParts,
    montant: l.montant,
    verseLe: l.verseLe,
  }));
  return { revenus, total: arrondi(revenus.reduce((total, r) => total + r.montant, 0)) };
}

// Couche service des revenus reçus du portefeuille (US-18)
export function creerRevenusRecusService(depot: DepotRevenusRecus) {
  async function listerRevenusRecus(utilisateurId: string): Promise<RevenusRecus> {
    const resultat = presenterRevenus(await depot.revenus(utilisateurId));
    // Logs métier : comptage seulement
    detaillerAction({ nombreRevenus: resultat.revenus.length });
    return resultat;
  }

  return loggable('RevenusRecusService', { listerRevenusRecus });
}

export type RevenusRecusService = ReturnType<typeof creerRevenusRecusService>;
