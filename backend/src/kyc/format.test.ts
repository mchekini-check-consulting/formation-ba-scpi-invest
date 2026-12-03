import { describe, expect, it } from 'vitest';
import { KYC_COMPLET } from './exemple.js';
import {
  MESSAGE_CHEVRONS,
  MESSAGE_TELEPHONE,
  SECTEUR_SANS_OBJET,
  erreursFormat,
  normaliser,
  premiereErreurFormat,
  secteurFacultatif,
  telephoneE164,
} from './format.js';

describe('format des réponses du KYC (AN-22)', () => {
  it('nom, prénom, nom de naissance : lettres, accents, espaces, tirets, apostrophes', () => {
    const valides = {
      nom: 'De La Fontaine-Ébrard',
      prenom: 'Marie-Hélène',
      nomNaissance: "Skłodowska d’Arc O'Neil",
    };
    expect(erreursFormat(valides)).toEqual({});
    expect(erreursFormat({ nom: 'Test123', prenom: 'J0hn', nomNaissance: 'A.B' })).toEqual({
      nom: 'Le nom ne peut contenir que des lettres.',
      prenom: 'Le prénom ne peut contenir que des lettres.',
      nomNaissance: 'Le nom de naissance ne peut contenir que des lettres.',
    });
    expect(erreursFormat({ nom: "'-" })).toEqual({
      nom: 'Le nom ne peut contenir que des lettres.',
    });
  });

  it('textes libres : < et > refusés, y compris dans les choix multiples', () => {
    expect(erreursFormat({ profession: '<script>alert(1)</script>' })).toEqual({
      profession: MESSAGE_CHEVRONS,
    });
    expect(erreursFormat({ nom: 'a<b' }).nom).toBe(MESSAGE_CHEVRONS);
    expect(erreursFormat({ origineFonds: ['Épargne', '>'] }).origineFonds).toBe(MESSAGE_CHEVRONS);
    expect(
      erreursFormat({ lieuNaissance: 'Paris 15e, France', adresse: '12 rue des Lilas' }),
    ).toEqual({});
  });

  it('KYC d’exemple valide ; premier message d’erreur sinon', () => {
    expect(premiereErreurFormat(KYC_COMPLET)).toBeNull();
    expect(premiereErreurFormat({ ...KYC_COMPLET, profession: '<b>' })).toBe(MESSAGE_CHEVRONS);
  });
});

describe('téléphone en E.164 (AN-25)', () => {
  it('formes nationales et internationales -> +33XXXXXXXXX', () => {
    for (const saisi of [
      '0612345678',
      '06 12 34 56 78',
      '612345678',
      '+33612345678',
      '+33 6 12 34 56 78',
      '+33 0612345678',
      '0033 6 12 34 56 78',
    ]) {
      expect(telephoneE164(saisi)).toBe('+33612345678');
    }
    expect(telephoneE164('0134567890', 'France')).toBe('+33134567890');
  });

  it('numéro invalide ou autre indicatif : null', () => {
    expect(telephoneE164('06123')).toBeNull();
    expect(telephoneE164('06 12 34 56 78 9')).toBeNull();
    expect(telephoneE164('+44 20 7946 0958')).toBeNull();
    expect(telephoneE164('abc')).toBeNull();
    expect(telephoneE164('0612345678', 'Belgique')).toBeNull();
  });

  it('erreur de format seulement pour l’indicatif de la France', () => {
    expect(erreursFormat({ telephone: '06123' }).telephone).toBe(MESSAGE_TELEPHONE);
    expect(erreursFormat({ telephone: '06123', indicatif: 'Belgique' })).toEqual({});
    expect(erreursFormat({ telephone: '+33 0612345678' })).toEqual({});
  });
});

describe('normaliser (AN-23, AN-25)', () => {
  it('téléphone en E.164, gardé tel quel s’il ne peut pas l’être', () => {
    expect(normaliser({ telephone: '06 12 34 56 78' }).telephone).toBe('+33612345678');
    expect(normaliser({ telephone: '123' }).telephone).toBe('123');
    expect(normaliser({ telephone: '' }).telephone).toBe('');
  });

  it('sans activité professionnelle : secteur « Sans objet » imposé ; retraité : facultatif', () => {
    expect(
      normaliser({ categorie: 'Sans activité professionnelle', secteur: 'Informatique' }).secteur,
    ).toBe(SECTEUR_SANS_OBJET);
    expect(normaliser({ categorie: 'Retraité', secteur: 'Informatique' }).secteur).toBe(
      'Informatique',
    );
    expect(secteurFacultatif({ categorie: 'Retraité' })).toBe(true);
    expect(secteurFacultatif({ categorie: 'Employé' })).toBe(false);
  });
});
