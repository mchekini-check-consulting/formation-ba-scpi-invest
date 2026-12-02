import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_SIMULATIONS } from './api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API des simulations enregistrées', () => {
  it('chaque appel vise la bonne route avec la session', async () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton-1');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ id: 7 }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const saisie = { nom: 'A', lignes: [] };
    await API_SIMULATIONS.lister('/api');
    await API_SIMULATIONS.lire(7, '/api');
    await API_SIMULATIONS.enregistrer(saisie, '/api');
    await API_SIMULATIONS.mettreAJour(7, saisie, '/api');
    await API_SIMULATIONS.renommer(7, 'B', '/api');
    await API_SIMULATIONS.dupliquer(7, '/api');
    fetchMock.mockResolvedValueOnce({ ok: true, status: 204 });
    expect(await API_SIMULATIONS.supprimer(7, '/api')).toBeNull();

    const appels = fetchMock.mock.calls.map(([url, o]) => [url, o.method ?? 'GET', o.body]);
    expect(appels).toEqual([
      ['/api/simulations', 'GET', undefined],
      ['/api/simulations/7', 'GET', undefined],
      ['/api/simulations', 'POST', JSON.stringify(saisie)],
      ['/api/simulations/7', 'PUT', JSON.stringify(saisie)],
      ['/api/simulations/7', 'PATCH', JSON.stringify({ nom: 'B' })],
      ['/api/simulations/7/copie', 'POST', undefined],
      ['/api/simulations/7', 'DELETE', undefined],
    ]);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer jeton-1');
  });
});
