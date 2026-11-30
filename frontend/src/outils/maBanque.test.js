import { afterEach, describe, expect, it, vi } from 'vitest';
import { emettreVirement, lireVirements } from './maBanque.js';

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
