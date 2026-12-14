import { describe, expect, it } from 'vitest';
import { fautesEnDebut, fautesTolerees, mots, niveau, rechercher } from './rechercheApprochee.js';

describe('recherche tolérante aux erreurs de saisie (écran)', () => {
  it('fautes tolérées selon la longueur du mot tapé (choix BA)', () => {
    expect(fautesTolerees('xl')).toBe(0);
    expect(fautesTolerees('zen')).toBe(1);
    expect(fautesTolerees('ncap')).toBe(1);
    expect(fautesTolerees('corum')).toBe(2);
  });

  it('mots : accents, majuscules, ligatures, espaces, tirets et apostrophes ignorés', () => {
    expect(mots('Iroko-Zen')).toEqual(['iroko', 'zen']);
    expect(mots("  Cœur d'Avenir  ")).toEqual(['coeur', 'd', 'avenir']);
    expect(mots('Épargne 100%')).toEqual(['epargne', '100%']);
    expect(mots('Ørsted — Pierre ’Plus')).toEqual(['orsted', 'pierre', 'plus']);
  });

  it('fautes en début de mot : en trop, en moins, changée, inversée', () => {
    expect(fautesEnDebut('corum', 'corumorigin', 2)).toBe(0);
    expect(fautesEnDebut('corun', 'corum', 2)).toBe(1);
    expect(fautesEnDebut('coprum', 'corum', 2)).toBe(1);
    expect(fautesEnDebut('zne', 'zen', 1)).toBe(1);
    expect(fautesEnDebut('atlas', 'corum', 1)).toBe(2);
  });

  it.each([
    ['corum', 'Corum Origin', 'exact'],
    ['origin corum', 'Corum Origin', 'exact'],
    ['IrokoZen', 'Iroko Zen', 'exact'],
    ['pierre papier', 'Pierre-Papier', 'exact'],
    ['Corun', 'Corum', 'approchant'],
    ['Iroko Zne', 'Iroko Zen', 'approchant'],
    ['irokozne', 'Iroko Zen', 'approchant'],
    ['Primvei', 'Primovie', 'approchant'],
    ['xm', 'Corum XL', null],
    ['kxrxm', 'Corum', null],
    ['corum', '', null],
  ])('« %s » -> « %s » : %s', (texte, libelle, attendu) => {
    expect(niveau(texte, libelle)).toBe(attendu);
  });

  it('rechercher : exacts puis approchants, ordre reçu gardé ; texte vide : tout', () => {
    const noms = ['Corum Origin', 'Coruna', 'Primovie', 'Corum XL'];
    expect(rechercher(noms, 'corun')).toEqual(['Coruna', 'Corum Origin', 'Corum XL']);
    expect(rechercher(noms, '  ')).toBe(noms);
    const options = [{ libelle: 'Primovie' }, { libelle: 'Iroko Zen' }];
    expect(rechercher(options, 'primvie', (o) => o.libelle)).toEqual([options[0]]);
  });
});
