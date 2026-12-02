import { describe, expect, it } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import { depotMouvementsMemoire } from './depot-memoire.js';
import { creerServiceMouvements, lireMouvement } from './service.js';

// Exemples du format validé (US-18) : prélèvement de V-2002, revenus du 4e trimestre
const PRELEVEMENT = {
  idMessage: 'mv-1',
  sens: 'DEBIT',
  nature: 'PRELEVEMENT',
  statut: 'EFFECTUE',
  emetteur: 'Transitions Europe',
  montant: 200,
  date: '2026-12-05',
  libelle: 'Versement programmé V-2002',
  motif: null,
};
const REVENUS = {
  idMessage: 'mv-2',
  sens: 'CREDIT',
  nature: 'REVENUS',
  statut: 'EFFECTUE',
  emetteur: 'Transitions Europe',
  montant: 37.5,
  date: '2027-01-15',
  libelle: 'Revenus T4 2026 — Transitions Europe',
};
const valeur = (champs: Record<string, unknown> = {}) =>
  JSON.stringify({ ...PRELEVEMENT, ...champs });

describe('lecture d’un mouvement (banque.mouvement.v1)', () => {
  it('prélèvement effectué', () => {
    expect(lireMouvement(valeur())).toEqual(PRELEVEMENT);
  });

  it('revenus : motif absent -> null ; textes nettoyés', () => {
    expect(lireMouvement(JSON.stringify({ ...REVENUS, emetteur: ' Transitions Europe ' }))).toEqual(
      { ...REVENUS, motif: null },
    );
  });

  it('prélèvement rejeté : motif gardé', () => {
    expect(
      lireMouvement(valeur({ statut: 'REJETE', motif: ' Provision insuffisante ' })),
    ).toMatchObject({ statut: 'REJETE', motif: 'Provision insuffisante' });
  });

  it.each([
    ['pas du json'],
    [null],
    ['[1]'],
    [valeur({ idMessage: ' ' })],
    [valeur({ sens: 'AUTRE' })],
    [valeur({ nature: 'VIREMENT' })],
    [valeur({ statut: 'EN_COURS' })],
    [valeur({ emetteur: undefined })],
    [valeur({ libelle: '' })],
    [valeur({ montant: 0 })],
    [valeur({ montant: '200' })],
    [valeur({ date: '05/12/2026' })],
  ])('illisible ou incomplet : %s', (v) => {
    expect(lireMouvement(v)).toBeNull();
  });
});

describe('réception des mouvements (US-18)', () => {
  it('gardés une fois, du plus récent au plus ancien ; doublon ignoré', async () => {
    const { log, lignes } = captureLogs();
    const service = creerServiceMouvements(depotMouvementsMemoire(), log);
    expect(await service.recevoir(valeur())).toBe('enregistre');
    expect(await service.recevoir(JSON.stringify(REVENUS))).toBe('enregistre');
    expect(await service.recevoir(valeur())).toBe('doublon');
    expect((await service.liste()).map((m) => m.idMessage)).toEqual(['mv-2', 'mv-1']);
    expect(lignes).toContainEqual(
      expect.objectContaining({
        layer: 'service',
        method: 'MouvementsService.recevoir',
        resultat: 'enregistre',
        nature: 'PRELEVEMENT',
        statut: 'EFFECTUE',
      }),
    );
    expect(lignes).toContainEqual(expect.objectContaining({ resultat: 'doublon' }));
    // Ni libellé, ni émetteur, ni montant dans les logs
    const texte = JSON.stringify(lignes);
    expect(texte).not.toContain('V-2002');
    expect(texte).not.toContain('Transitions');
  });

  it('message illisible : ignoré, log warn, rien gardé', async () => {
    const { log, lignes } = captureLogs();
    const service = creerServiceMouvements(depotMouvementsMemoire(), log);
    expect(await service.recevoir('{}')).toBe('ignore');
    expect(await service.liste()).toEqual([]);
    expect(lignes).toContainEqual(expect.objectContaining({ level: 'warn', resultat: 'ignore' }));
  });

  it('remise à zéro : tout effacé, nombre renvoyé', async () => {
    const service = creerServiceMouvements(depotMouvementsMemoire(), captureLogs().log);
    await service.recevoir(valeur());
    expect(await service.vider()).toBe(1);
    expect(await service.liste()).toEqual([]);
  });
});
