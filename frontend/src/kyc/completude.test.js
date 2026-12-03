import { describe, expect, it } from 'vitest';
import { erreursDe, premiereEtapeIncomplete } from './completude.js';
import { ETAPES } from './etapes.js';
import { MESSAGE_PIECE_MANQUANTE } from './pieces.js';

const ETAPE_PIECES = ETAPES.find((e) => e.id === 'pieces');

describe('Complétude du dossier KYC (AN-26)', () => {
  it('étape des pièces : pièces obligatoires manquantes', () => {
    const reponses = { nationalite: 'Maroc', origineFonds: [], ppe: 'Non' };
    const erreurs = erreursDe(ETAPE_PIECES, reponses, [{ type: 'identite' }]);
    expect(erreurs.titre_sejour).toBe(MESSAGE_PIECE_MANQUANTE);
    expect(erreurs.identite).toBeUndefined();
  });

  it('étape de formulaire : erreurs de ses champs', () => {
    expect(Object.keys(erreursDe(ETAPES[0], {}, [])).length).toBeGreaterThan(0);
  });

  it('dossier vide : première étape incomplète = 1re étape', () => {
    expect(premiereEtapeIncomplete({}, [])).toBe(0);
  });
});
