import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  emettreVirement,
  estRejete,
  jourCivil,
  lireMouvements,
  lireVirements,
  montantSigne,
} from './maBanque.js';

afterEach(() => vi.unstubAllGlobals());

const SAISIE = {
  ibanBeneficiaire: 'FR7630006000011234567890189',
  bicBeneficiaire: 'AGRIFRPPXXX',
  montant: '3000',
  libelle: 'SIP-COME-20261113-4HX8QA',
};

describe('appel au backend banque-investisseur (US-15)', () => {
  it('local : /api/banque-investisseur/virements (relais vite.config.js)', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ virements: [] }) });
    vi.stubGlobal('fetch', fetch);
    await expect(lireVirements()).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledWith('/api/banque-investisseur/virements');
  });

  it('lecture en erreur : message compréhensible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502 }));
    await expect(lireVirements('/x')).rejects.toThrow('La banque ne répond pas (502).');
  });

  it('virement : POST /virements, renvoie le virement émis', async () => {
    const virement = { ...SAISIE, idMessage: 'v-1', montant: 3000 };
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ virement }) });
    vi.stubGlobal('fetch', fetch);
    await expect(emettreVirement(SAISIE)).resolves.toEqual(virement);
    expect(fetch).toHaveBeenCalledWith('/api/banque-investisseur/virements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(SAISIE),
    });
  });

  it('virement refusé : message du backend, sinon message générique', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ message: 'IBAN du bénéficiaire invalide.' }),
      }),
    );
    await expect(emettreVirement(SAISIE, '/x')).rejects.toThrow('IBAN du bénéficiaire invalide.');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => Promise.reject() }),
    );
    await expect(emettreVirement(SAISIE, '/x')).rejects.toThrow('La banque ne répond pas (502).');
  });
});

describe('mouvements reçus sur le compte (US-18)', () => {
  it('local : /api/banque-investisseur/mouvements', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ mouvements: [] }) });
    vi.stubGlobal('fetch', fetch);
    await expect(lireMouvements()).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledWith('/api/banque-investisseur/mouvements');
  });

  it('lecture en erreur : message compréhensible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502 }));
    await expect(lireMouvements('/x')).rejects.toThrow('La banque ne répond pas (502).');
  });

  it('montant signé : − au débit, + au crédit, deux décimales', () => {
    expect(montantSigne({ sens: 'DEBIT', montant: 200 })).toMatch(/^−200,00\s?€$/);
    expect(montantSigne({ sens: 'CREDIT', montant: 37.5 })).toMatch(/^\+37,50\s?€$/);
  });

  it('rejet et date', () => {
    expect(estRejete({ statut: 'REJETE' })).toBe(true);
    expect(estRejete({ statut: 'EFFECTUE' })).toBe(false);
    expect(jourCivil('2026-12-05')).toBe('05/12/2026');
    expect(jourCivil(null)).toBe('—');
  });
});
