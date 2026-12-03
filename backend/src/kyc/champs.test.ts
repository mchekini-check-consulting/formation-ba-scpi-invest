import { describe, expect, it } from 'vitest';
import {
  age,
  champsIncomplets,
  nationaliteAmericaine,
  nettoyer,
  residentFrance,
  usPerson,
  usPersonNiee,
} from './champs.js';
import { KYC_COMPLET } from './exemple.js';

const LE = new Date(2026, 10, 4);

describe('nettoyer les réponses reçues', () => {
  it('garde les champs connus au bon format, ignore le reste', () => {
    const propre = nettoyer({
      nom: 'Martin',
      origineFonds: ['Donation', 3, 'Gains au jeu'],
      email: 'pirate@exemple.fr',
      inconnu: 'x',
      prenom: 12,
      ppe: ['Oui'],
    });
    expect(propre).toEqual({ nom: 'Martin', origineFonds: ['Donation', 'Gains au jeu'] });
  });

  it('coupe les textes trop longs et les listes trop longues', () => {
    const propre = nettoyer({
      nom: 'a'.repeat(1000),
      origineFonds: Array.from({ length: 50 }, (_, i) => `choix ${i}`),
    });
    expect(propre.nom).toHaveLength(300);
    expect(propre.origineFonds).toHaveLength(20);
  });

  it('réponses absentes ou mal formées : objet vide', () => {
    expect(nettoyer({ telephone: '06 12 34 56 78', indicatif: 'France' })).toEqual({
      telephone: '+33612345678', // E.164 (AN-25)
      indicatif: 'France',
    });
    expect(champsIncomplets(KYC_COMPLET, LE)).not.toContain('indicatif'); // facultatif
    expect(nettoyer(undefined)).toEqual({});
    expect(nettoyer('texte')).toEqual({});
    expect(nettoyer(['a'])).toEqual({});
    expect(nettoyer(null)).toEqual({});
  });
});

describe('champs incomplets avant validation', () => {
  it('KYC complet : rien ne manque (nom de naissance facultatif)', () => {
    expect(champsIncomplets(KYC_COMPLET, LE)).toEqual([]);
  });

  it('champs vides ou absents', () => {
    const { nom: _nom, ...sansNom } = KYC_COMPLET;
    expect(champsIncomplets({ ...sansNom, prenom: '  ', origineFonds: [] }, LE)).toEqual([
      'nom',
      'prenom',
      'origineFonds',
    ]);
  });

  it('secteur facultatif pour un retraité (AN-23)', () => {
    const retraite = { ...KYC_COMPLET, categorie: 'Retraité', secteur: '' };
    expect(champsIncomplets(retraite, LE)).toEqual([]);
    expect(champsIncomplets({ ...retraite, categorie: 'Employé' }, LE)).toEqual(['secteur']);
  });

  it('champs au mauvais format enregistrés avant les contrôles (AN-22)', () => {
    expect(champsIncomplets({ ...KYC_COMPLET, nom: 'Test123', profession: '<b>' }, LE)).toEqual([
      'nom',
      'profession',
    ]);
  });

  it('plus de pays de résidence fiscale demandé', () => {
    const autrePays = { ...KYC_COMPLET, residenceFiscale: 'Autre pays' };
    expect(champsIncomplets(autrePays, LE)).toEqual([]);
    expect(nettoyer({ paysResidenceFiscale: 'Belgique' })).toEqual({});
  });

  it('résident en France : adresse et résidence fiscale en France', () => {
    expect(residentFrance(KYC_COMPLET)).toBe(true);
    expect(residentFrance({ ...KYC_COMPLET, residenceFiscale: 'Autre pays' })).toBe(false);
    expect(residentFrance({ ...KYC_COMPLET, pays: 'Belgique' })).toBe(false);
    expect(residentFrance({})).toBe(false);
  });

  it('US Person : réponse « Oui » seulement', () => {
    expect(usPerson(KYC_COMPLET)).toBe(false);
    expect(usPerson({ ...KYC_COMPLET, usPerson: 'Oui' })).toBe(true);
    expect(usPerson({})).toBe(false);
  });

  it('date de naissance : majeur et au format AAAA-MM-JJ', () => {
    expect(champsIncomplets({ ...KYC_COMPLET, dateNaissance: '2010-01-01' }, LE)).toEqual([
      'dateNaissance',
    ]);
    expect(champsIncomplets({ ...KYC_COMPLET, dateNaissance: '15/01/1980' }, LE)).toEqual([
      'dateNaissance',
    ]);
  });

  it('âge révolu, anniversaire compris', () => {
    expect(age('2008-11-04', LE)).toBe(18);
    expect(age('2008-11-05', LE)).toBe(17);
    expect(age('2008-12-01', LE)).toBe(17);
  });
});

describe('nationalité américaine et US Person', () => {
  it.each(['États-Unis', 'etats unis', 'Américaine', 'franco-américain'])('%s : américaine', (n) =>
    expect(nationaliteAmericaine({ nationalite: n })).toBe(true),
  );

  it.each(['France', 'Française', 'Mexique', ''])('%s : non américaine', (n) =>
    expect(nationaliteAmericaine({ nationalite: n })).toBe(false),
  );

  it('« Non » à US Person avec la nationalité américaine : réponse niée', () => {
    const americain = { ...KYC_COMPLET, nationalite: 'États-Unis' };
    expect(usPersonNiee({ ...americain, usPerson: 'Non' })).toBe(true);
    expect(usPersonNiee({ ...americain, usPerson: 'Oui' })).toBe(false);
    expect(usPersonNiee(KYC_COMPLET)).toBe(false);
    expect(usPersonNiee({})).toBe(false);
  });
});
