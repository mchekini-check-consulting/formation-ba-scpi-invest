import { describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import {
  creerDonneesTestService,
  ERREURS_DATE_DEPOT,
  type DatesDossier,
  type DepotDonneesTest,
} from './donnees-test-service.js';

// 02/12/2026 à midi à Paris
const MAINTENANT = new Date('2026-12-02T11:00:00Z');

function preparer(dates: Partial<DatesDossier> | null = {}) {
  const depot: DepotDonneesTest = {
    viderDemandes: vi.fn(),
    datesDossier: vi.fn().mockResolvedValue(
      dates && {
        demandeLe: new Date('2026-12-02T09:00:00Z'),
        accuseReceptionLe: null,
        paiementLe: null,
        ...dates,
      },
    ),
    changerDateDepot: vi.fn(async (_id: number, jour: string) => new Date(`${jour}T09:00:00Z`)),
  };
  const service = creerDonneesTestService(depot, captureLogs().log, () => MAINTENANT);
  return { depot, service };
}

describe('antidater la date de dépôt d’un dossier (US-18, outil de test)', () => {
  it('date de la même année, avant accusé et paiement : enregistrée, numéro inchangé', async () => {
    const { depot, service } = preparer({
      accuseReceptionLe: '2026-01-20',
      paiementLe: '2026-01-25',
    });
    expect(await service.antidater('BS-2026-000010', '2026-01-15')).toEqual({
      numero: 'BS-2026-000010',
      demandeLe: '2026-01-15T09:00:00.000Z',
    });
    expect(depot.changerDateDepot).toHaveBeenCalledWith(10, '2026-01-15');
  });

  it.each([
    ['BS-10', '2026-01-15', {}, 400, ERREURS_DATE_DEPOT.numero],
    ['BS-2026-000010', '15/01/2026', {}, 400, ERREURS_DATE_DEPOT.date],
    ['BS-2026-000010', '2025-12-31', {}, 400, ERREURS_DATE_DEPOT.annee],
    ['BS-2026-000010', '2026-12-03', {}, 400, ERREURS_DATE_DEPOT.futur],
    [
      'BS-2026-000010',
      '2026-02-01',
      { accuseReceptionLe: '2026-01-20' },
      400,
      ERREURS_DATE_DEPOT.apresAccuse,
    ],
    [
      'BS-2026-000010',
      '2026-02-01',
      { paiementLe: '2026-01-25' },
      400,
      ERREURS_DATE_DEPOT.apresPaiement,
    ],
    ['BS-2026-000010', '2026-01-15', null, 404, ERREURS_DATE_DEPOT.inconnu],
  ])('%s le %s (%j) : %i', async (numero, date, dates, status, message) => {
    const { depot, service } = preparer(dates);
    await expect(service.antidater(numero, date)).rejects.toMatchObject({ status, message });
    expect(depot.changerDateDepot).not.toHaveBeenCalled();
  });
});
