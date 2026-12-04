import { describe, expect, it } from 'vitest';
import { accord, pluriel } from './pluriel.js';

describe('AN-47 : accord en nombre', () => {
  it('0 et 1 au singulier, 2 et plus au pluriel', () => {
    expect([0, 1, 2, 180].map((n) => pluriel(n, 'part'))).toEqual([
      '0 part',
      '1 part',
      '2 parts',
      '180 parts',
    ]);
  });

  it('pluriel irrégulier et nombre reçu en texte', () => {
    expect(pluriel(1, 'SCPI trouvée', 'SCPI trouvées')).toBe('1 SCPI trouvée');
    expect(pluriel('3', 'SCPI trouvée', 'SCPI trouvées')).toBe('3 SCPI trouvées');
    expect(accord(1, 'correspond', 'correspondent')).toBe('correspond');
    expect(accord(5, 'correspond', 'correspondent')).toBe('correspondent');
    expect(accord(-1.5, 'an')).toBe('an');
  });
});
