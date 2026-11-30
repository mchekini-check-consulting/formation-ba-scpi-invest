import { afterEach, describe, expect, it, vi } from 'vitest';
import { envoyerAccuse, envoyerDecision, lireMessages, remettreAZero } from './boiteScpi.js';

describe('remise à zéro des données de test (3 backends)', () => {
  const ok = (corps) => ({ ok: true, json: async () => corps });

  it('local : les trois backends, dans l’ordre, par leurs relais', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok({ dossiers: 1, messagesTraites: 2 }))
      .mockResolvedValueOnce(ok({ virements: 3 }))
      .mockResolvedValueOnce(ok({ decisions: 4 }));
    vi.stubGlobal('fetch', fetch);
    expect(await remettreAZero('localhost')).toEqual({
      erreur: null,
      resultats: {
        plateforme: { dossiers: 1, messagesTraites: 2 },
        banque: { virements: 3 },
        scpi: { decisions: 4 },
      },
    });
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['/api/outils/donnees-test/remise-a-zero', 'POST'],
      ['/api/banque-investisseur/remise-a-zero', 'POST'],
      ['/api/societe-gestion/remise-a-zero', 'POST'],
    ]);
  });

  it('en ligne : par le gateway', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({}));
    vi.stubGlobal('fetch', fetch);
    await remettreAZero('frontend.formation-ba-scpi-invest.dev.check-consulting.net');
    expect(fetch.mock.calls[2][0]).toBe(
      'https://gateway.formation-ba-scpi-invest.dev.check-consulting.net/societe-gestion/remise-a-zero',
    );
  });

  it('étape en échec : arrêt, étapes déjà faites gardées', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok({ dossiers: 1, messagesTraites: 0 }))
      .mockResolvedValueOnce({ ok: false, status: 502 });
    vi.stubGlobal('fetch', fetch);
    expect(await remettreAZero('localhost')).toEqual({
      erreur: 'Banque ne répond pas (502) : remise à zéro arrêtée à cette étape.',
      resultats: { plateforme: { dossiers: 1, messagesTraites: 0 } },
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('backend injoignable : arrêt à la première étape', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await remettreAZero('localhost')).toEqual({
      erreur: 'SCPI Invest ne répond pas : remise à zéro arrêtée à cette étape.',
      resultats: {},
    });
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('appel au backend societe-gestion', () => {
  it('local : /api/societe-gestion/messages (relais vite.config.js)', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ messages: [] }) });
    vi.stubGlobal('fetch', fetch);
    await expect(lireMessages()).resolves.toEqual({ messages: [] });
    expect(fetch).toHaveBeenCalledWith('/api/societe-gestion/messages');
  });

  it('réponse en erreur : message compréhensible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502 }));
    await expect(lireMessages('/x')).rejects.toThrow('La société de gestion ne répond pas (502).');
  });

  // US-13
  it('accusé de réception : POST /accuses, renvoie le message envoyé', async () => {
    const message = { idMessage: 'a', idDossier: 'BS-2026-000001' };
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message }) });
    vi.stubGlobal('fetch', fetch);
    await expect(envoyerAccuse('BS-2026-000001')).resolves.toEqual(message);
    expect(fetch).toHaveBeenCalledWith('/api/societe-gestion/accuses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"idDossier":"BS-2026-000001","variante":"normal"}',
    });
  });

  it('accusé refusé : message du backend, sinon message générique', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 409, json: async () => ({ message: 'Non.' }) }),
    );
    await expect(envoyerAccuse('BS-2026-000001', 'doublon', '/x')).rejects.toThrow('Non.');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => Promise.reject() }),
    );
    await expect(envoyerAccuse('BS-2026-000001', 'normal', '/x')).rejects.toThrow(
      'La société de gestion ne répond pas (502).',
    );
  });

  // US-14
  it('décision : POST /decisions avec le motif, renvoie le message envoyé', async () => {
    const message = { idMessage: 'd', idDossier: 'BS-2026-000001', decision: 'REFUSEE' };
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message }) });
    vi.stubGlobal('fetch', fetch);
    await expect(envoyerDecision('BS-2026-000001', 'refusee', 'KYC')).resolves.toEqual(message);
    expect(fetch).toHaveBeenCalledWith('/api/societe-gestion/decisions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"idDossier":"BS-2026-000001","variante":"refusee","libelleMotif":"KYC"}',
    });
  });

  it('décision refusée : message du backend, sinon message générique', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 409, json: async () => ({ message: 'Non.' }) }),
    );
    await expect(envoyerDecision('BS-2026-000001', 'doublon', '', '/x')).rejects.toThrow('Non.');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => Promise.reject() }),
    );
    await expect(envoyerDecision('BS-2026-000001', 'acceptee', '', '/x')).rejects.toThrow(
      'La société de gestion ne répond pas (502).',
    );
  });
});
