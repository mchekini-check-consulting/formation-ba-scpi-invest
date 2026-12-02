import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  lireRevenusRecus,
  listerInvestissements,
  listerVersementsProgrammes,
  partNette,
} from './api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API du portefeuille (US-20)', () => {
  it('listerInvestissements : GET /portefeuille/investissements avec la session', async () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton-1');
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ scpis: [] }) });
    vi.stubGlobal('fetch', fetchMock);

    expect(await listerInvestissements('/api')).toEqual({ scpis: [] });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/portefeuille/investissements');
    expect(options.headers.Authorization).toBe('Bearer jeton-1');
  });

  it('adresse par défaut : celle du backend (apiBase)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ scpis: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    await listerInvestissements();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/portefeuille/investissements');
  });
});

describe('API du portefeuille (US-21)', () => {
  it('listerVersementsProgrammes : GET /portefeuille/versements avec la session', async () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton-2');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ versements: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await listerVersementsProgrammes()).toEqual({ versements: [] });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/portefeuille/versements');
    expect(options.headers.Authorization).toBe('Bearer jeton-2');
  });
});

describe('API du portefeuille (US-23)', () => {
  const reponse = (corps) =>
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(corps) });

  it('partNette : POST /estimation-fiscale avec le revenu annuel de chaque SCPI', async () => {
    const fetchMock = reponse({ revenus: 1320, net: 696.96 });
    vi.stubGlobal('fetch', fetchMock);
    const lignes = [
      { scpiId: 1, revenuAnnuel: 840 },
      { scpiId: 2, revenuAnnuel: 480 },
    ];

    expect(await partNette(lignes, '/api')).toBeCloseTo(0.528);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/estimation-fiscale');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ lignes });
  });

  it('partNette : aucun revenu -> null, sans appel', async () => {
    const fetchMock = reponse({ revenus: 0, net: 0 });
    vi.stubGlobal('fetch', fetchMock);
    expect(await partNette([])).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await partNette([{ scpiId: 1, revenuAnnuel: 0 }])).toBeNull();
  });
});

describe('API du portefeuille (US-18)', () => {
  it('lireRevenusRecus : GET /portefeuille/revenus avec la session', async () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton-3');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ revenus: [], total: 0 }),
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await lireRevenusRecus()).toEqual({ revenus: [], total: 0 });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/portefeuille/revenus');
    expect(options.headers.Authorization).toBe('Bearer jeton-3');
  });
});
