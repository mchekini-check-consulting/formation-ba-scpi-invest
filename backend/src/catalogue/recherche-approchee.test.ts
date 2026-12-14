import { describe, expect, it } from 'vitest';
import { classer, fautesEnDebut, fautesTolerees, mots, niveau } from './recherche-approchee.js';

describe('recherche tolérante aux erreurs de saisie', () => {
  it('fautes tolérées selon la longueur du mot tapé (choix BA)', () => {
    expect(fautesTolerees('xl')).toBe(0);
    expect(fautesTolerees('zen')).toBe(1);
    expect(fautesTolerees('ncap')).toBe(1);
    expect(fautesTolerees('corum')).toBe(2);
    expect(fautesTolerees('primovie')).toBe(2);
  });

  it('mots : accents, majuscules, espaces, tirets et apostrophes ignorés', () => {
    expect(mots('Iroko-Zen')).toEqual(['iroko', 'zen']);
    expect(mots("  Cœur d'Avenir  ")).toEqual(['coeur', 'd', 'avenir']);
    expect(mots('Épargne 100%')).toEqual(['epargne', '100%']);
    expect(mots('Pierre — Papier ’Plus')).toEqual(['pierre', 'papier', 'plus']);
  });

  it('fautes en début de mot : en trop, en moins, changée, inversée', () => {
    expect(fautesEnDebut('corum', 'corumorigin', 2)).toBe(0);
    expect(fautesEnDebut('corun', 'corum', 2)).toBe(1);
    expect(fautesEnDebut('coprum', 'corum', 2)).toBe(1);
    expect(fautesEnDebut('crum', 'corum', 2)).toBe(1);
    expect(fautesEnDebut('zne', 'zen', 1)).toBe(1);
    expect(fautesEnDebut('primvei', 'primovie', 2)).toBe(2);
    // au-delà de la limite : limite + 1, sans tout calculer
    expect(fautesEnDebut('atlas', 'corum', 1)).toBe(2);
  });

  it.each([
    ['corum', 'Corum Origin'],
    ['UM OR', 'Corum Origin'],
    ['origin corum', 'Corum Origin'],
    ['IrokoZen', 'Iroko Zen'],
    ['iroko-zen', 'Iroko Zen'],
    ['pierre papier', 'Pierre-Papier'],
    ['0%', 'Epargne 100%'],
    ['upeka', 'Upéka'],
  ])('exact : « %s » -> « %s »', (texte, libelle) => {
    expect(niveau(texte, libelle)).toBe('exact');
  });

  it.each([
    ['Corun', 'Corum'],
    ['Coprum', 'Corum Origin'],
    ['Iroko Zne', 'Iroko Zen'],
    ['zne iroko', 'Iroko Zen'],
    ['irokozne', 'Iroko Zen'],
    ['Primvei', 'Primovie'],
    ['Primoviee', 'Primovie'],
    ['Pirre Plus', 'Pierre Plus'],
  ])('approchant : « %s » -> « %s »', (texte, libelle) => {
    expect(niveau(texte, libelle)).toBe('approchant');
  });

  it.each([
    ['xm', 'Corum XL'],
    ['zan', 'Corum Origin'],
    ['kxrxm', 'Corum'],
    ['introuvable', 'Pierre Plus'],
    ['e_', 'Epargne 100%'],
    ['corum atlas', 'Corum Origin'],
    ['corum', ''],
    ['  ', 'Corum'],
  ])('aucun : « %s » -> « %s »', (texte, libelle) => {
    expect(niveau(texte, libelle)).toBeNull();
  });

  it('classer : exactes et approchantes, sur le nom ou la société de gestion', () => {
    const candidats = [
      { id: 1, nom: 'Corum Origin', gerant: 'Corum' },
      { id: 2, nom: 'Upéka', gerant: 'Corum' },
      { id: 3, nom: 'Coruna', gerant: null },
      { id: 4, nom: 'Primovie', gerant: 'Primonial' },
      { id: 5, nom: 'Iroko Zen', gerant: 'Iroko' },
    ];
    expect(classer('corum', candidats)).toEqual({ exacts: [1, 2], approchants: [3] });
    expect(classer('corun', candidats)).toEqual({ exacts: [3], approchants: [1, 2] });
    expect(classer('primonail', candidats)).toEqual({ exacts: [], approchants: [4] });
    expect(classer('rien', candidats)).toEqual({ exacts: [], approchants: [] });
  });
});
