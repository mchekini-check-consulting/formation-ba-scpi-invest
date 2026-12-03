import { describe, expect, it } from 'vitest';
import { NATIONALITES, PAYS, TERRITOIRES, filtrerPays, normaliser, paysParNom } from './pays.js';

describe('liste des pays (nationalité)', () => {
  it('noms en français, triés, sans territoire inhabité', () => {
    expect(PAYS.length).toBeGreaterThan(200);
    expect(PAYS[0]).toEqual({ code: 'af', nom: 'Afghanistan' });
    expect(paysParNom('france')).toEqual({ code: 'fr', nom: 'France' });
    expect(paysParNom('Antarctique')).toBeNull();
    expect(paysParNom(undefined)).toBeNull();
  });

  it('recherche sans accents, ceux qui commencent par le texte en premier', () => {
    expect(normaliser(' Élysée ')).toBe('elysee');
    expect(filtrerPays('').length).toBe(PAYS.length);
    expect(filtrerPays('etats').map((p) => p.nom)[0]).toMatch(/^État/);
    expect(filtrerPays('ital').map((p) => p.nom)).toEqual(['Italie']);
    expect(filtrerPays('zzz')).toEqual([]);
    // nom tapé en entier : en premier, même si un autre nom commence pareil
    expect(filtrerPays('guinee').map((p) => p.nom)[0]).toBe('Guinée');
    expect(filtrerPays('Niger').map((p) => p.nom)[0]).toBe('Niger');
  });
});

describe('AN-24 : nationalités = États souverains, sans les territoires', () => {
  it('« Fran » ne propose que France (plus Guyane ni Polynésie française)', () => {
    expect(filtrerPays('Fran', NATIONALITES).map((p) => p.nom)).toEqual(['France']);
    // les territoires restent dans la liste complète des pays
    expect(filtrerPays('Fran').map((p) => p.nom)).toContain('Guyane française');
  });

  it('193 États membres de l’ONU + Vatican, Palestine et Taïwan', () => {
    expect(NATIONALITES).toHaveLength(196);
    expect(NATIONALITES.every((p) => !TERRITOIRES.has(p.code))).toBe(true);
    expect(PAYS.length - NATIONALITES.length).toBe(TERRITOIRES.size);
    const codes = NATIONALITES.map((p) => p.code);
    expect(codes).toEqual(expect.arrayContaining(['fr', 'us', 'va', 'ps', 'tw', 'ch']));
  });

  it.each(['re', 'gp', 'mq', 'yt', 'nc', 'pm', 'wf', 'gl', 'pr', 'hk', 'mo', 'gi', 'bm'])(
    '%s : territoire, pas une nationalité',
    (code) => {
      expect(NATIONALITES.some((p) => p.code === code)).toBe(false);
      expect(PAYS.some((p) => p.code === code)).toBe(true);
    },
  );

  it('recherche par nom dans la liste des nationalités', () => {
    expect(paysParNom('Guadeloupe', NATIONALITES)).toBeNull();
    expect(paysParNom('Guadeloupe')).toEqual({ code: 'gp', nom: 'Guadeloupe' });
    expect(paysParNom('etats-unis', NATIONALITES)?.code).toBe('us');
  });
});
