import { describe, expect, it } from 'vitest';
import { adresseDe, avecRetour, lireRetour } from './retour.js';

describe('retour vers l’écran d’origine', () => {
  it('ajoute l’adresse d’origine à la cible, encodée', () => {
    expect(avecRetour('/investir/3', '/comparaison?scpi=3,7')).toBe(
      '/investir/3?retour=%2Fcomparaison%3Fscpi%3D3%2C7',
    );
    expect(avecRetour('/simulation?scpi=3:1', '/simulations')).toBe(
      '/simulation?scpi=3:1&retour=%2Fsimulations',
    );
  });

  it('adresse de l’écran affiché : chemin et paramètres', () => {
    expect(adresseDe({ pathname: '/comparaison', search: '?scpi=1,2' })).toBe(
      '/comparaison?scpi=1,2',
    );
  });

  it('libellé selon l’écran d’origine', () => {
    const libelle = (adresse) => lireRetour(adresse).libelle;
    expect(libelle('/catalogue/12')).toBe('Retour à la fiche');
    expect(libelle('/catalogue')).toBe('Retour au catalogue');
    expect(libelle('/comparaison?scpi=3,7&fiche=3')).toBe('Retour au comparateur');
    expect(libelle('/simulations')).toBe('Retour à mes simulations');
    expect(libelle('/simulation?scpi=1:1')).toBe('Retour à la simulation');
    expect(libelle('/investir/3?retour=%2Fcatalogue')).toBe('Retour à l’investissement');
    expect(libelle('/portefeuille')).toBe('Retour au portefeuille');
    expect(libelle('/profil')).toBe('Retour');
    expect(lireRetour('/comparaison?scpi=3').to).toBe('/comparaison?scpi=3');
  });

  it('rien sans adresse, ni vers un autre site', () => {
    for (const valeur of [null, '', 'https://autre.site', '//autre.site', '/\\autre.site']) {
      expect(lireRetour(valeur)).toBeUndefined();
    }
  });
});
