import { describe, expect, it } from 'vitest';
import {
  LIGNES_INVALIDES,
  LIGNES_MAX,
  NOM_INVALIDE,
  NOM_MAX,
  nomDeCopie,
  NOTE_INVALIDE,
  NOTE_MAX,
  RESULTAT_INVALIDE,
  verifierLignes,
  verifierNom,
  verifierNote,
  verifierResultat,
  verifierSaisie,
} from './regles.js';

const PLEINE = { scpiId: 3, parts: 10, type: 'pleine-propriete', dureeDemembrement: 7, duree: 10 };
const NUE = { scpiId: 7, parts: '5', type: 'nue-propriete', dureeDemembrement: 5, duree: 12 };
const CORPS = {
  nom: ' Retraite ',
  note: ' À comparer ',
  lignes: [PLEINE],
  montant: 2020,
  revenusNetsAn: 104.5,
  duree: 10,
};

describe('règles des simulations enregistrées', () => {
  it('nom : espaces retirés, obligatoire, longueur limitée', () => {
    expect(verifierNom('  Ma simulation  ')).toBe('Ma simulation');
    expect(verifierNom('   ')).toBeNull();
    expect(verifierNom(42)).toBeNull();
    expect(verifierNom('x'.repeat(NOM_MAX))).toHaveLength(NOM_MAX);
    expect(verifierNom('x'.repeat(NOM_MAX + 1))).toBeNull();
  });

  it('note : facultative, longueur limitée', () => {
    expect(verifierNote(undefined)).toBeNull();
    expect(verifierNote(null)).toBeNull();
    expect(verifierNote('  ')).toBeNull();
    expect(verifierNote(' À voir ')).toBe('À voir');
    expect(verifierNote(3)).toBeUndefined();
    expect(verifierNote('x'.repeat(NOTE_MAX + 1))).toBeUndefined();
  });

  it('lignes valides : nombres entiers, pas de démembrement en pleine propriété', () => {
    expect(verifierLignes([PLEINE, NUE])).toEqual([
      { scpiId: 3, parts: 10, type: 'pleine-propriete', dureeDemembrement: null, duree: 10 },
      { scpiId: 7, parts: 5, type: 'nue-propriete', dureeDemembrement: 5, duree: 12 },
    ]);
  });

  it('lignes refusées', () => {
    expect(verifierLignes([])).toBeNull();
    expect(verifierLignes('x')).toBeNull();
    expect(verifierLignes(Array(LIGNES_MAX + 1).fill(PLEINE))).toBeNull();
    expect(verifierLignes([PLEINE, null])).toBeNull();
    expect(verifierLignes([{ ...PLEINE, scpiId: null }])).toBeNull();
    expect(verifierLignes([{ ...PLEINE, parts: 0 }])).toBeNull();
    expect(verifierLignes([{ ...PLEINE, parts: 1.5 }])).toBeNull();
    expect(verifierLignes([{ ...PLEINE, type: 'viager' }])).toBeNull();
    expect(verifierLignes([{ ...PLEINE, duree: 31 }])).toBeNull();
    expect(verifierLignes([{ ...NUE, dureeDemembrement: null }])).toBeNull();
    expect(verifierLignes([{ ...NUE, type: 'usufruit', dureeDemembrement: 0 }])).toBeNull();
  });

  it('résultat : montant, revenus nets (facultatifs), durée', () => {
    expect(verifierResultat({ montant: 2020, revenusNetsAn: 104.5, duree: 10 })).toEqual({
      montant: 2020,
      revenusNetsAn: 104.5,
      duree: 10,
    });
    expect(verifierResultat({ montant: 0, duree: 1 })).toEqual({
      montant: 0,
      revenusNetsAn: null,
      duree: 1,
    });
    expect(verifierResultat({ montant: -1, duree: 10 })).toBeNull();
    expect(verifierResultat({ montant: '20', duree: 10 })).toBeNull();
    expect(verifierResultat({ montant: 20, revenusNetsAn: Number.NaN, duree: 10 })).toBeNull();
    expect(verifierResultat({ montant: 20, duree: 0 })).toBeNull();
  });

  it('saisie complète, ou un message par champ', () => {
    expect(verifierSaisie(CORPS)).toEqual({
      saisie: { ...CORPS, nom: 'Retraite', note: 'À comparer', lignes: verifierLignes([PLEINE]) },
    });
    expect(verifierSaisie({ note: 5 })).toEqual({
      erreurs: {
        nom: NOM_INVALIDE,
        note: NOTE_INVALIDE,
        lignes: LIGNES_INVALIDES,
        resultat: RESULTAT_INVALIDE,
      },
    });
  });

  it('nom d’une copie, raccourci si besoin', () => {
    expect(nomDeCopie('Retraite')).toBe('Retraite (copie)');
    expect(nomDeCopie('x'.repeat(NOM_MAX))).toHaveLength(NOM_MAX);
  });
});
