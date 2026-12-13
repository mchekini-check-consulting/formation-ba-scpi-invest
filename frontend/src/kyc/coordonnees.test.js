import { describe, expect, it } from 'vitest';
import {
  adresseChoisie,
  erreurNumeroVoie,
  MESSAGE_NUMERO_VOIE,
  numeroDe,
  chiffresCodePostal,
  chiffresNationaux,
  codePostalValide,
  erreurCodePostal,
  MESSAGE_CODE_POSTAL_INCONNU,
  MESSAGE_DEPARTEMENT,
  filtrerCodePostal,
  filtrerTelephone,
  messageCodePostal,
  telephoneE164,
  telephoneLisible,
  telephoneSaisi,
  telephoneValide,
} from './coordonnees.js';

describe('code postal selon le pays', () => {
  it('pays à code numérique : nombre de chiffres attendu', () => {
    expect(chiffresCodePostal('France')).toBe(5);
    expect(chiffresCodePostal('belgique')).toBe(4);
    expect(chiffresCodePostal('Royaume-Uni')).toBeNull();
    expect(chiffresCodePostal('')).toBeNull();
    expect(chiffresCodePostal(undefined)).toBeNull();
  });

  it('frappe : lettres retirées et longueur limitée pour un pays à code numérique', () => {
    expect(filtrerCodePostal('69a00 3', 'France')).toBe('69003');
    expect(filtrerCodePostal('7500812', 'France')).toBe('75008');
    expect(filtrerCodePostal('B-1000', 'Belgique')).toBe('1000');
  });

  it('frappe : lettres gardées (en majuscules) pour les autres pays', () => {
    expect(filtrerCodePostal('sw1a 1aa!', 'Royaume-Uni')).toBe('SW1A 1AA');
    expect(filtrerCodePostal('1012 ab', 'Pays-Bas')).toBe('1012 AB');
    expect(filtrerCodePostal('h2x 1y4 extra long', '')).toBe('H2X 1Y4 EX');
  });

  it('contrôle : longueur exacte en chiffres, sinon format libre avec au moins un chiffre', () => {
    expect(codePostalValide('69003', 'France')).toBe(true);
    expect(codePostalValide('6900', 'France')).toBe(false);
    expect(codePostalValide('1000', 'Belgique')).toBe(true);
    expect(codePostalValide('SW1A 1AA', 'Royaume-Uni')).toBe(true);
    expect(codePostalValide('ABC', 'Royaume-Uni')).toBe(false);
    expect(messageCodePostal('France')).toBe(
      'Code postal invalide : 5 chiffres attendus pour ce pays.',
    );
    expect(messageCodePostal('Canada')).toContain('lettres, chiffres');
  });
});

describe('téléphone selon l’indicatif', () => {
  it('frappe : seulement chiffres et espaces', () => {
    expect(filtrerTelephone('06.12-34 ab56 78')).toBe('061234 56 78');
    expect(filtrerTelephone('+32 470 12 34 56')).toBe('32 470 12 34 56');
    expect(filtrerTelephone('0'.repeat(30))).toHaveLength(20);
  });

  it('nombre de chiffres attendu pour le pays de l’indicatif (0 initial non compté)', () => {
    expect(telephoneValide('06 12 34 56 78', 'France')).toBe(true);
    expect(telephoneValide('6 12 34 56 78', 'France')).toBe(true);
    expect(telephoneValide('0033 6 12 34 56 78', 'France')).toBe(true);
    expect(telephoneValide('06 12 34 56', 'France')).toBe(false);
    expect(telephoneValide('0470 12 34 56', 'Belgique')).toBe(true);
    expect(telephoneValide('0470 12 34 56', 'États-Unis')).toBe(false);
    expect(telephoneValide('06 12 34 56 78', 'Italie')).toBe(true); // le 0 compte en Italie
    expect(telephoneValide('1234', 'Islande')).toBe(true); // autre pays : 4 à 14 chiffres
    expect(telephoneValide('123', 'Islande')).toBe(false);
  });

  it('autre caractère que chiffres et espaces : refusé', () => {
    expect(telephoneValide('01.46.00.12.34', 'France')).toBe(false);
    expect(telephoneValide('6+12345678', 'France')).toBe(false);
    expect(chiffresNationaux('06 12', 'France')).toBe('612');
  });

  it('numéro déjà enregistré en E.164 (AN-25) : accepté', () => {
    expect(telephoneValide('+33612345678', 'France')).toBe(true);
    expect(telephoneValide('+33 6 12 34 56 78', 'France')).toBe(true);
    expect(telephoneValide('+33 6 12', 'France')).toBe(false);
    expect(chiffresNationaux('+33 0612345678', 'France')).toBe('612345678');
    // sans « + », 33 n'est pas pris pour l'indicatif
    expect(chiffresNationaux('33612', 'France')).toBe('33612');
  });
});

describe('téléphone : E.164 et affichage (AN-25)', () => {
  it('enregistré en E.164 quelle que soit la saisie', () => {
    for (const saisi of ['0612345678', '06 12 34 56 78', '+33612345678', '+33 0612345678']) {
      expect(telephoneE164(saisi, 'France')).toBe('+33612345678');
    }
    expect(telephoneE164('01 34 56 78 90', 'France')).toBe('+33134567890');
    expect(telephoneE164('', 'France')).toBe('');
  });

  it('affiché « +33 6 12 34 56 78 », anciennes formes comprises', () => {
    for (const enregistre of [
      '+33612345678',
      '0612345678',
      '06 12 34 56 78',
      '+33 0612345678',
      '+33 06 12 34 56 78',
    ]) {
      expect(telephoneLisible(enregistre, 'France')).toBe('+33 6 12 34 56 78');
    }
    expect(telephoneLisible('0134567890', 'France')).toBe('+33 1 34 56 78 90');
    expect(telephoneLisible('', 'France')).toBe('');
  });

  it('zone de saisie : E.164 remis au format national, saisie en cours inchangée', () => {
    expect(telephoneSaisi('+33612345678', 'France')).toBe('06 12 34 56 78');
    expect(telephoneSaisi('06123', 'France')).toBe('06123');
    expect(telephoneSaisi(undefined, 'France')).toBe('');
  });
});

describe('adresse : numéro de la voie (AN-27)', () => {
  const gare = { libelle: 'Rue de la Gare 95360 Montmagny', adresse: 'Rue de la Gare' };

  it('numéro en tête de l’adresse', () => {
    expect(numeroDe('1 place de la Gare')).toBe('1');
    expect(numeroDe(' 12 bis rue des Lilas')).toBe('12 bis');
    expect(numeroDe('3B, chemin du Moulin')).toBe('3B');
    expect(numeroDe('Rue du 8 Mai 1945')).toBeNull();
    expect(numeroDe('1er étage')).toBeNull();
    expect(numeroDe(undefined)).toBeNull();
  });

  it('voie sans numéro : numéro tapé ajouté, sinon numéro manquant signalé', () => {
    expect(adresseChoisie(gare, '1 place de la Gare Montmagny')).toEqual({
      ...gare,
      adresse: '1 Rue de la Gare',
      sansNumero: false,
    });
    expect(adresseChoisie(gare, 'rue de la gare')).toEqual({ ...gare, sansNumero: true });
    const lilas = { adresse: '12 Rue des Lilas' };
    expect(adresseChoisie(lilas, '7 rue des lilas')).toEqual({ ...lilas, sansNumero: false });
  });

  it('numéro exigé seulement pour une voie choisie sans numéro ; saisie libre acceptée', () => {
    expect(erreurNumeroVoie('Rue de la Gare', 'Rue de la Gare')).toBe(MESSAGE_NUMERO_VOIE);
    expect(erreurNumeroVoie('2 Rue de la Gare', 'Rue de la Gare')).toBeNull();
    expect(erreurNumeroVoie('Lieu-dit Le Bourg', 'Rue de la Gare')).toBeNull();
    expect(erreurNumeroVoie('Lieu-dit Le Bourg', undefined)).toBeNull();
  });
});

describe('rectificatifs KYC : code postal français', () => {
  it('département existant obligatoire, même sans réponse du service des communes', () => {
    for (const code of ['00000', '00100', '96000', '99999']) {
      expect(erreurCodePostal(code, 'France')).toBe(MESSAGE_DEPARTEMENT);
    }
    for (const code of ['01000', '20000', '69003', '75001', '95360', '97400', '98000']) {
      expect(erreurCodePostal(code, 'France')).toBeNull();
    }
  });

  it('format vérifié d’abord ; code inconnu du service des communes refusé', () => {
    expect(erreurCodePostal('6900', 'France')).toBe(messageCodePostal('France'));
    expect(erreurCodePostal('75999', 'France', '75999')).toBe(MESSAGE_CODE_POSTAL_INCONNU);
    // Signalement d'un autre code (saisie changée depuis) : ignoré
    expect(erreurCodePostal('75001', 'France', '75999')).toBeNull();
  });

  it('autres pays : format seulement', () => {
    expect(erreurCodePostal('00000', 'Allemagne', '00000')).toBeNull();
    expect(erreurCodePostal('123', 'Allemagne')).toBe(messageCodePostal('Allemagne'));
  });
});
