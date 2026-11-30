import { detaillerAction } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import type { DepotPortefeuille, LigneInvestissement } from '../portefeuille/service.js';
import { estimer } from './calcul.js';
import type { DepotEstimation, ReponseEstimation } from './estimation.js';
import type { DepotFiscalite } from './service.js';

// US-07 (SCPI-256), écran « Mes informations fiscales » : estimation fiscale des revenus du
// portefeuille de l'investisseur connecté (règle 1), avec le calcul commun (calcul.ts).
//   - Investissements retenus : actifs (« Paiement reçu, investissement actif »), hors
//     nue-propriété, SCPI au taux de distribution connu.
//   - Revenu annuel d'un dossier (C6) = montant × dernier taux de distribution.
//   - Délai de jouissance (choix du BA, 30/11/2026) : l'estimation porte sur les 12
//     prochains mois (du 1er du mois suivant à la fin du 12e mois) ; un dossier ne rapporte
//     que les mois qui commencent à sa date de jouissance ou après :
//     revenu estimé = revenu annuel × mois en jouissance ÷ 12.
//   - Une ligne par SCPI (somme de ses dossiers) ; SCPI sans revenu sur la période omises.
// Montants et informations fiscales : jamais dans les logs (seul le nombre de lignes).

export const MOIS_ESTIMES = 12;

export type Periode = { debut: string; fin: string }; // AAAA-MM-JJ

export type ReponseEstimationPortefeuille = ReponseEstimation & { periode: Periode };

type DepotInvestissements = Pick<DepotPortefeuille, 'investissements'>;

const date = (annee: number, mois: number, jour: number) =>
  new Date(Date.UTC(annee, mois, jour)).toISOString().slice(0, 10);

// Mois de [annee, mois] (mois de 0 à 11) à l'heure de Paris
function moisCourant(aujourdHui: Date): [number, number] {
  const [annee, mois] = new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
  })
    .format(aujourdHui)
    .split('-')
    .map(Number);
  return [annee, mois - 1];
}

// Premiers jours des 12 mois suivant le mois en cours : « 2026-12-01 » … « 2027-11-01 »
export function moisEstimes(aujourdHui: Date): string[] {
  const [annee, mois] = moisCourant(aujourdHui);
  return Array.from({ length: MOIS_ESTIMES }, (_, i) => date(annee, mois + 1 + i, 1));
}

// Du 1er du mois suivant au dernier jour du 12e mois
export function periodeEstimee(aujourdHui: Date): Periode {
  const [annee, mois] = moisCourant(aujourdHui);
  return { debut: date(annee, mois + 1, 1), fin: date(annee, mois + 1 + MOIS_ESTIMES, 0) };
}

// Revenu d'un dossier sur la période (0 s'il n'en produit pas)
export function revenuSurPeriode(ligne: LigneInvestissement, mois: string[]): number {
  const { jouissanceLe, tauxDistribution } = ligne;
  if (
    ligne.statut !== 'investissement_actif' ||
    ligne.type === 'nue_propriete' ||
    jouissanceLe === null ||
    tauxDistribution === null
  ) {
    return 0;
  }
  const moisEnJouissance = mois.filter((debut) => debut >= jouissanceLe).length;
  return (((ligne.montant * tauxDistribution) / 100) * moisEnJouissance) / MOIS_ESTIMES;
}

// Lignes { scpiId, revenuAnnuel } du calcul : une par SCPI, au centime, revenu > 0
export function revenusDuPortefeuille(lignes: LigneInvestissement[], aujourdHui: Date) {
  const mois = moisEstimes(aujourdHui);
  const parScpi = new Map<number, number>();
  for (const ligne of lignes) {
    const revenu = revenuSurPeriode(ligne, mois);
    if (revenu > 0) parScpi.set(ligne.scpiId, (parScpi.get(ligne.scpiId) ?? 0) + revenu);
  }
  return [...parScpi].map(([scpiId, revenu]) => ({
    scpiId,
    revenuAnnuel: Math.round(revenu * 100) / 100,
  }));
}

export function creerEstimationPortefeuilleService(
  depot: DepotEstimation,
  fiscalite: DepotFiscalite,
  portefeuille: DepotInvestissements,
  maintenant: () => Date = () => new Date(),
) {
  async function estimerPortefeuille(
    utilisateurId: string,
  ): Promise<ReponseEstimationPortefeuille> {
    const aujourdHui = maintenant();
    const lignes = revenusDuPortefeuille(
      await portefeuille.investissements(utilisateurId),
      aujourdHui,
    );
    detaillerAction({ lignes: lignes.length });
    const parametres = await depot.lireParametres();
    const partsFrance = await depot.partsFrance(lignes.map((l) => l.scpiId));
    const informations = await fiscalite.lire(utilisateurId);
    // SCPI retirée du catalogue depuis l'investissement : sans répartition, revenu français
    const revenus = lignes.map((l) => ({ ...l, partFrance: partsFrance.get(l.scpiId) ?? null }));
    return {
      ...estimer(revenus, parametres, informations),
      tauxProposes: [...new Set(parametres.bareme.map((t) => t.taux))].sort((a, b) => a - b),
      tauxParDefaut: parametres.tauxForfaitaire,
      periode: periodeEstimee(aujourdHui),
    };
  }

  return loggable('EstimationPortefeuilleService', { estimerPortefeuille });
}

export type EstimationPortefeuilleService = ReturnType<typeof creerEstimationPortefeuilleService>;
