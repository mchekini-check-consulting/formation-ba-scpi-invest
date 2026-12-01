import { describe, expect, it, vi } from 'vitest';
import {
  creerVersementsPortefeuilleService,
  MOTIF_NON_COMMUNIQUE,
  presenter,
  type LigneVersement,
} from './versements.js';

const ligne = (champs: Partial<LigneVersement> = {}): LigneVersement => ({
  id: 1,
  scpiId: 7,
  scpiNom: 'Iroko Zen',
  nombreParts: 1,
  montant: 202,
  intervalleMois: 3,
  prochaineEcheanceLe: '2026-12-05',
  cumulVerse: 404,
  statut: 'actif',
  dernierPrelevementLe: '2026-09-05',
  dernierPrelevementResultat: 'effectue',
  dernierPrelevementMotif: null,
  ...champs,
});

describe('presenter (US-21, SCPI-268)', () => {
  it('critère d’acceptation : versement actif, une ligne avec ses informations', () => {
    expect(presenter([ligne()])).toEqual({
      versements: [
        {
          id: 1,
          scpiId: 7,
          scpiNom: 'Iroko Zen',
          nombreParts: 1,
          montant: 202,
          intervalleMois: 3,
          prochaineEcheanceLe: '2026-12-05',
          cumulVerse: 404,
          statut: 'actif',
          dernierRejet: null,
        },
      ],
    });
  });

  it('critère d’acceptation : dernier prélèvement rejeté, avec sa date et son motif', () => {
    const [versement] = presenter([
      ligne({
        dernierPrelevementResultat: 'rejete',
        dernierPrelevementMotif: 'Provision insuffisante',
      }),
    ]).versements;
    expect(versement.dernierRejet).toEqual({ le: '2026-09-05', motif: 'Provision insuffisante' });
  });

  it('rejet sans libellé : « Motif non communiqué par la SCPI » (US-18 règle 5)', () => {
    for (const motif of [null, '  ']) {
      const [versement] = presenter([
        ligne({ dernierPrelevementResultat: 'rejete', dernierPrelevementMotif: motif }),
      ]).versements;
      expect(versement.dernierRejet?.motif).toBe(MOTIF_NON_COMMUNIQUE);
    }
  });

  it('aucun prélèvement encore : pas de rejet', () => {
    const [versement] = presenter([
      ligne({ dernierPrelevementLe: null, dernierPrelevementResultat: null }),
    ]).versements;
    expect(versement.dernierRejet).toBeNull();
  });

  it('prochaine échéance la plus proche d’abord, puis le plus ancien versement', () => {
    const { versements } = presenter([
      ligne({ id: 3, prochaineEcheanceLe: '2027-01-10' }),
      ligne({ id: 2, prochaineEcheanceLe: '2026-12-05' }),
      ligne({ id: 1, prochaineEcheanceLe: '2026-12-05' }),
    ]);
    expect(versements.map((v) => v.id)).toEqual([1, 2, 3]);
  });

  it('critère d’acceptation : aucun versement, liste vide', () => {
    expect(presenter([])).toEqual({ versements: [] });
  });
});

describe('creerVersementsPortefeuilleService', () => {
  it('listerVersements : lit les versements de l’investisseur et les présente', async () => {
    const versements = vi.fn().mockResolvedValue([ligne()]);
    const service = creerVersementsPortefeuilleService({ versements });
    const resultat = await service.listerVersements('u1');
    expect(versements).toHaveBeenCalledWith('u1');
    expect(resultat.versements).toHaveLength(1);
  });
});
