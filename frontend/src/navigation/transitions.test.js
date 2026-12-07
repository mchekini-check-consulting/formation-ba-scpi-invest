import { describe, expect, it } from 'vitest';
import { classeEntree } from './transitions.js';

describe('classeEntree', () => {
  it('écrans connectés (sidebar + bandeau) : affichés sans animation', () => {
    for (const chemin of [
      '/catalogue',
      '/catalogue/12',
      '/catalogue/12/',
      '/investir/12',
      '/demandes/14',
      '/comparaison',
      '/simulation',
      '/simulations',
      '/profil',
      '/profil-investisseur/mise-a-jour',
      '/fiscalite',
      '/portefeuille',
      '/versements/nouveau',
    ]) {
      expect(classeEntree(chemin)).toBe('ecran-direct');
    }
  });

  it('accueil, connexion, inscription, KYC, pages légales : fondu', () => {
    for (const chemin of [
      '/',
      '/connexion',
      '/inscription',
      '/connaissance-client',
      '/formulaire-investisseur',
      '/cgu',
    ]) {
      expect(classeEntree(chemin)).toBe('ecran-entre');
    }
  });
});
