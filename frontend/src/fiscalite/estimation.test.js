import { afterEach, describe, expect, it, vi } from 'vitest';
import { estimerPortefeuille, formaterTmi, libellePeriode, libelleTmi } from './estimation.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const texte = (valeur) => valeur.replace(/\s/g, ' ');

describe('estimation fiscale du portefeuille (US-07)', () => {
  it('estimerPortefeuille : GET /estimation-fiscale/portefeuille avec la session', async () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton-1');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ impot: 472 }),
    });
    vi.stubGlobal('fetch', fetchMock);
    expect(await estimerPortefeuille('/api')).toEqual({ impot: 472 });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/estimation-fiscale/portefeuille');
    expect(options.headers).toEqual({ Authorization: 'Bearer jeton-1' });
  });

  it('libellePeriode : mois et années en toutes lettres', () => {
    expect(libellePeriode({ debut: '2026-12-01', fin: '2027-11-30' })).toBe(
      'de décembre 2026 à novembre 2027',
    );
  });

  it('formaterTmi et libelleTmi : flèche seulement si la TMI monte', () => {
    expect(texte(formaterTmi(30))).toBe('30 %');
    expect(texte(libelleTmi(11, 30))).toBe('11 % → 30 %');
    expect(texte(libelleTmi(30, 30))).toBe('30 %');
  });
});
