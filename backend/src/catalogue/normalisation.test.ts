import { describe, expect, it } from 'vitest';
import {
  LETTRES_ACCENTUEES,
  LETTRES_SANS_ACCENT,
  LIGATURES,
  RECHERCHE_MIN,
  normaliser,
} from './normalisation.js';

describe('Normalisation de la recherche du Catalogue (AN-12)', () => {
  it('accents et majuscules ignorés', () => {
    expect(normaliser('Upéka')).toBe('upeka');
    expect(normaliser('UPEKA')).toBe('upeka');
    expect(normaliser('Arkéa REIM')).toBe('arkea reim');
    expect(normaliser('Bêta Santé')).toBe('beta sante');
    expect(normaliser('ÉPARGNE Foncière')).toBe('epargne fonciere');
  });

  it('ligatures et ø remplacées par leurs lettres', () => {
    expect(normaliser('Cœur de Ville')).toBe('coeur de ville');
    expect(normaliser('ŒUVRE')).toBe('oeuvre');
    expect(normaliser('Æther')).toBe('aether');
    expect(normaliser('Ørsted')).toBe('orsted');
  });

  it('autres caractères inchangés (chiffres, %, _, espaces)', () => {
    expect(normaliser('Épargne 100% _x')).toBe('epargne 100% _x');
  });

  it('table du translate() SQL : une lettre pour une, cohérente avec normaliser()', () => {
    const accentuees = [...LETTRES_ACCENTUEES];
    const sansAccent = [...LETTRES_SANS_ACCENT];
    expect(sansAccent).toHaveLength(accentuees.length);
    accentuees.forEach((lettre, i) => {
      expect(sansAccent[i]).toMatch(/^[a-zA-Z]$/);
      expect(sansAccent[i].toLowerCase()).toBe(normaliser(lettre));
    });
  });

  it('ligatures SQL cohérentes avec normaliser()', () => {
    for (const [ligature, lettres] of LIGATURES) expect(normaliser(ligature)).toBe(lettres);
  });

  it('recherche à partir de 2 caractères', () => {
    expect(RECHERCHE_MIN).toBe(2);
  });
});
