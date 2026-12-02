import { describe, expect, it } from 'vitest';
import { dureesDemembrement } from './demembrement.js';

const DECOTES = [
  { duree: 10, partNuePropriete: 65 },
  { duree: 3, partNuePropriete: 87 },
];

describe('durées de démembrement (correction US-11)', () => {
  it('de la plus courte à la plus longue, avec le prix d’une part en nue-propriété et en usufruit', () => {
    expect(dureesDemembrement(true, DECOTES, 200)).toEqual([
      { duree: 3, prixNuePropriete: 174, prixUsufruit: 26 },
      { duree: 10, prixNuePropriete: 130, prixUsufruit: 70 },
    ]);
  });

  it('prix arrondis au centime', () => {
    expect(dureesDemembrement(true, [{ duree: 7, partNuePropriete: 71 }], 210.15)).toEqual([
      { duree: 7, prixNuePropriete: 149.21, prixUsufruit: 60.94 },
    ]);
  });

  it.each([
    ['démembrement non autorisé', false, DECOTES, 200],
    ['démembrement non renseigné', null, DECOTES, 200],
    ['aucune durée au catalogue', true, [], 200],
    ['prix de part inconnu', true, DECOTES, null],
    ['prix de part nul', true, DECOTES, 0],
  ] as const)('%s : aucune durée proposée', (_cas, autorise, decotes, prix) => {
    expect(dureesDemembrement(autorise, [...decotes], prix)).toEqual([]);
  });
});
