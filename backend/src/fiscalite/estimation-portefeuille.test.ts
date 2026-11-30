import { describe, expect, it, vi } from 'vitest';
import type { LigneInvestissement } from '../portefeuille/service.js';
import type { Parametres } from './calcul.js';
import {
  creerEstimationPortefeuilleService,
  moisEstimes,
  periodeEstimee,
  revenuSurPeriode,
  revenusDuPortefeuille,
} from './estimation-portefeuille.js';
import type { DepotEstimation } from './estimation.js';
import type { DepotFiscalite, InformationsFiscales } from './service.js';

const PARAMETRES: Parametres = {
  bareme: [
    { plafond: 11600, taux: 0 },
    { plafond: 29579, taux: 11 },
    { plafond: 84577, taux: 30 },
    { plafond: 181917, taux: 41 },
    { plafond: null, taux: 45 },
  ],
  prelevementsSociaux: 17.2,
  tauxForfaitaire: 30,
};

// 30 novembre 2026, 12 h (Paris) : période de décembre 2026 à novembre 2027
const AUJOURDHUI = new Date('2026-11-30T11:00:00Z');

// 20 000 € à 5 % : 1 000 € par an (C6), en jouissance depuis le 1er juin 2026
function dossier(modif: Partial<LigneInvestissement> = {}): LigneInvestissement {
  return {
    id: 1,
    scpiId: 1,
    scpiNom: 'Alpha',
    gerant: 'Gérant',
    nombreParts: 100,
    montant: 20000,
    type: 'pleine_propriete',
    mode: 'ponctuel',
    statut: 'investissement_actif',
    demandeLe: new Date('2026-03-01T10:00:00Z'),
    jouissanceLe: '2026-06-01',
    referenceVirement: null,
    motifRefus: null,
    tauxDistribution: 5,
    pays: [],
    secteurs: [],
    ...modif,
  };
}

describe('période estimée (12 prochains mois)', () => {
  it('du 1er du mois suivant à la fin du 12e mois', () => {
    expect(periodeEstimee(AUJOURDHUI)).toEqual({ debut: '2026-12-01', fin: '2027-11-30' });
    const mois = moisEstimes(AUJOURDHUI);
    expect(mois).toHaveLength(12);
    expect(mois[0]).toBe('2026-12-01');
    expect(mois[11]).toBe('2027-11-01');
  });

  it('le mois est celui de Paris (31 décembre 23 h 30 UTC = 1er janvier à Paris)', () => {
    expect(periodeEstimee(new Date('2026-12-31T23:30:00Z'))).toEqual({
      debut: '2027-02-01',
      fin: '2028-01-31',
    });
  });
});

describe('revenu d’un dossier sur la période', () => {
  const mois = moisEstimes(AUJOURDHUI);

  it('déjà en jouissance : année pleine (C6)', () => {
    expect(revenuSurPeriode(dossier(), mois)).toBe(1000);
  });

  it('jouissance au 1er mars 2027 : 9 mois sur 12, pas de revenu pendant le délai', () => {
    expect(revenuSurPeriode(dossier({ jouissanceLe: '2027-03-01' }), mois)).toBe(750);
  });

  it('jouissance en cours de mois : revenus à partir du mois suivant', () => {
    expect(revenuSurPeriode(dossier({ jouissanceLe: '2027-03-15' }), mois)).toBeCloseTo(666.67);
  });

  it('jouissance après la période : aucun revenu', () => {
    expect(revenuSurPeriode(dossier({ jouissanceLe: '2027-12-01' }), mois)).toBe(0);
  });

  it.each([
    ['pas encore actif', { statut: 'acceptee_attente_paiement' as const }],
    ['refusé', { statut: 'refusee' as const }],
    ['nue-propriété', { type: 'nue_propriete' as const }],
    ['sans date de jouissance', { jouissanceLe: null }],
    ['taux de distribution inconnu', { tauxDistribution: null }],
  ])('%s : aucun revenu', (_cas, modif) => {
    expect(revenuSurPeriode(dossier(modif), mois)).toBe(0);
  });

  it('usufruit : produit un revenu', () => {
    expect(revenuSurPeriode(dossier({ type: 'usufruit' }), mois)).toBe(1000);
  });
});

describe('revenus du portefeuille', () => {
  it('une ligne par SCPI (somme des dossiers), au centime, SCPI sans revenu omises', () => {
    const lignes = revenusDuPortefeuille(
      [
        dossier(),
        dossier({ id: 2, montant: 10000, jouissanceLe: '2027-03-15' }),
        dossier({ id: 3, scpiId: 2, montant: 7000, tauxDistribution: 4.5 }),
        dossier({ id: 4, scpiId: 3, type: 'nue_propriete' }),
      ],
      AUJOURDHUI,
    );
    expect(lignes).toEqual([
      { scpiId: 1, revenuAnnuel: 1333.33 },
      { scpiId: 2, revenuAnnuel: 315 },
    ]);
  });
});

function preparer(
  informations: InformationsFiscales | null,
  investissements: LigneInvestissement[],
) {
  const depot = {
    lireParametres: vi.fn().mockResolvedValue(PARAMETRES),
    partsFrance: vi.fn().mockResolvedValue(
      new Map<number, number | null>([
        [1, 100],
        [2, 20],
      ]),
    ),
  } satisfies DepotEstimation;
  const fiscalite = {
    lire: vi.fn().mockResolvedValue(informations),
    enregistrer: vi.fn(),
    effacer: vi.fn(),
  } satisfies DepotFiscalite;
  const portefeuille = { investissements: vi.fn().mockResolvedValue(investissements) };
  const service = creerEstimationPortefeuilleService(
    depot,
    fiscalite,
    portefeuille,
    () => AUJOURDHUI,
  );
  return { depot, fiscalite, portefeuille, service };
}

const SEUL_40000: InformationsFiscales = {
  revenuNetImposable: 40000,
  situationFamiliale: 'seul',
  nombreEnfants: 0,
};

describe('estimation fiscale du portefeuille (US-07)', () => {
  it('scénario « SCPI 100 % française » : impôt 472 €, période renvoyée', async () => {
    const { service, portefeuille, fiscalite, depot } = preparer(SEUL_40000, [dossier()]);
    const estimation = await service.estimerPortefeuille('u1');
    expect(portefeuille.investissements).toHaveBeenCalledWith('u1');
    expect(fiscalite.lire).toHaveBeenCalledWith('u1');
    expect(depot.partsFrance).toHaveBeenCalledWith([1]);
    expect(estimation).toMatchObject({
      avecInformations: true,
      revenus: 1000,
      impot: 472,
      net: 528,
      foyer: { parts: 1, tmi: 30 },
      periode: { debut: '2026-12-01', fin: '2027-11-30' },
      tauxParDefaut: 30,
      tauxProposes: [0, 11, 30, 41, 45],
    });
  });

  it('scénario « SCPI en partie étrangère » : impôt 228,96 €', async () => {
    const { service } = preparer(SEUL_40000, [dossier({ scpiId: 2 })]);
    const estimation = await service.estimerPortefeuille('u1');
    expect(estimation).toMatchObject({ impot: 228.96, prelevementsSociaux: 34.4 });
  });

  it('sans informations fiscales : 30 % forfaitaire', async () => {
    const { service } = preparer(null, [dossier()]);
    const estimation = await service.estimerPortefeuille('u1');
    expect(estimation).toMatchObject({ avecInformations: false, tauxApplique: 30, impot: 300 });
  });

  it('SCPI retirée du catalogue (sans répartition) : revenu traité comme français', async () => {
    const { service } = preparer(null, [dossier({ scpiId: 9 })]);
    const estimation = await service.estimerPortefeuille('u1');
    expect(estimation.lignes).toEqual([
      expect.objectContaining({ scpiId: 9, revenuFrance: 1000, revenuEtranger: 0 }),
    ]);
  });

  it('aucun investissement actif : revenus et impôt à 0', async () => {
    const { service } = preparer(SEUL_40000, []);
    const estimation = await service.estimerPortefeuille('u1');
    expect(estimation).toMatchObject({ revenus: 0, impot: 0, net: 0, lignes: [] });
  });
});
