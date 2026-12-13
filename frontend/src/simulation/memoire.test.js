import { afterEach, describe, expect, it } from 'vitest';
import {
  adresseReprise,
  garderSimulation,
  lireSimulationEnCours,
  oublierSimulation,
} from './memoire.js';

afterEach(oublierSimulation);

describe('simulation en cours gardée pendant la visite', () => {
  it('rien au départ ; gardée puis relue ; oubliée', () => {
    expect(lireSimulationEnCours()).toBeNull();
    const simulation = { origine: null, lignes: [{ cle: 1 }], taux: 11 };
    garderSimulation(simulation);
    expect(lireSimulationEnCours()).toBe(simulation);
    oublierSimulation();
    expect(lireSimulationEnCours()).toBeNull();
  });
});

describe('adresseReprise', () => {
  it('garde la sélection et le retour, retire ?simulation= et ?nouvelle', () => {
    expect(adresseReprise({ pathname: '/simulation', search: '' })).toBe('/simulation');
    expect(adresseReprise({ pathname: '/simulation', search: '?nouvelle' })).toBe('/simulation');
    expect(adresseReprise({ pathname: '/simulation', search: '?simulation=4' })).toBe(
      '/simulation',
    );
    expect(
      adresseReprise({ pathname: '/simulation', search: '?scpi=1%3A250&retour=%2Fcatalogue' }),
    ).toBe('/simulation?scpi=1%3A250&retour=%2Fcatalogue');
  });
});
