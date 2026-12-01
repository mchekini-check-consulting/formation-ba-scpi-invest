import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerVersement, lireContexteVersement } from './api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function reponse(corps, status = 200) {
  return vi.fn().mockResolvedValue({ ok: true, status, json: () => Promise.resolve(corps) });
}

describe('API des versements programmés (US-17)', () => {
  it('lireContexteVersement : GET /versements/contexte', async () => {
    const fetchMock = reponse({ scpis: [] });
    vi.stubGlobal('fetch', fetchMock);
    expect(await lireContexteVersement('/api')).toEqual({ scpis: [] });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/versements/contexte');
  });

  it('creerVersement : POST /versements avec la saisie et la session', async () => {
    sessionStorage.setItem('scpi-invest.session', 'jeton-1');
    const fetchMock = reponse({ id: 2002 }, 201);
    vi.stubGlobal('fetch', fetchMock);
    const saisie = { scpiId: 1, nombreParts: 1 };

    expect(await creerVersement(saisie, '/api')).toEqual({ id: 2002 });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/versements');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual(saisie);
    expect(options.headers.Authorization).toBe('Bearer jeton-1');
  });
});
