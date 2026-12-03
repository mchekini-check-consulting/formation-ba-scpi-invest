import { describe, expect, it } from 'vitest';
import {
  NON_COMMUNIQUE,
  SEGMENTS,
  formaterCapitalisation,
  formaterDate,
  formaterMontant,
  formaterTaux,
  formaterTexte,
  libelleTotal,
  libelleVoir,
  pastilleCashback,
  segmentsPleins,
} from './format.js';

describe('AN-14 : nombre de SCPI en tête du Catalogue, singulier et pluriel', () => {
  it.each([
    [0, {}, 'Aucune SCPI disponible'],
    [1, {}, '1 SCPI disponible'],
    [53, {}, '53 SCPI disponibles'],
    [0, { filtre: true }, 'Aucune SCPI pour ces critères'],
    [1, { filtre: true }, '1 SCPI correspond à vos critères'],
    [4, { filtre: true }, '4 SCPI correspondent à vos critères'],
    [0, { recherche: true }, 'Aucune SCPI pour cette recherche'],
    [1, { recherche: true }, '1 SCPI correspond à votre recherche'],
    [1, { recherche: true, filtre: true }, '1 SCPI correspond à votre recherche'],
    [27, { recherche: true }, '27 SCPI correspondent à votre recherche'],
  ])('%i SCPI, %j -> « %s »', (total, contexte, attendu) => {
    expect(libelleTotal(total, contexte)).toBe(attendu);
  });
});

describe('AN-16 : bouton « Voir » du panneau des filtres', () => {
  it.each([
    [undefined, 'Voir les SCPI'],
    [0, 'Voir les SCPI'],
    [1, 'Voir la SCPI'],
    [12, 'Voir les 12 SCPI'],
  ])('%s SCPI -> « %s »', (total, attendu) => {
    expect(libelleVoir(total)).toBe(attendu);
  });
});

// Espaces insécables (fine ou non) -> espace simple
const espacesSimples = (texte) => texte.replaceAll(/\s/gu, ' ');
const sansEspace = (texte) => texte.replaceAll(' ', ' ');

describe('mise en forme du Catalogue (US-08)', () => {
  it('taux de distribution en %, à 2 décimales', () => {
    expect(sansEspace(formaterTaux(5.1))).toBe('5,10 %');
    expect(sansEspace(formaterTaux(0))).toBe('0,00 %');
  });

  it('capitalisation en Md€, M€ ou €', () => {
    expect(sansEspace(formaterCapitalisation(1250000000))).toBe('1,25 Md€');
    expect(sansEspace(formaterCapitalisation(289000000))).toBe('289 M€');
    expect(sansEspace(formaterCapitalisation(850000))).toBe('850 000 €');
  });

  it('montant au format C4 : espace pour les milliers, décimales si pas rond', () => {
    expect(espacesSimples(formaterMontant(1090))).toBe('1 090 €');
    expect(espacesSimples(formaterMontant(500))).toBe('500 €');
    expect(espacesSimples(formaterMontant(2085.5))).toBe('2 085,50 €');
    expect(espacesSimples(formaterMontant('1090'))).toBe('1 090 €');
    expect(espacesSimples(formaterMontant(0))).toBe('0 €');
  });

  it('SCPI-252 : pastille du cashback en %, aucune si 0 ou absent', () => {
    expect(sansEspace(pastilleCashback(5))).toBe('Cashback 5 %');
    expect(sansEspace(pastilleCashback(2.5))).toBe('Cashback 2,50 %');
    for (const vide of [0, null, undefined, '']) {
      expect(pastilleCashback(vide)).toBeNull();
    }
  });

  it('jauge : segments pleins arrondis au % le plus proche, de 0 à 10', () => {
    expect(SEGMENTS).toBe(10);
    expect(segmentsPleins(8.35)).toBe(8);
    expect(segmentsPleins(2.6)).toBe(3);
    expect(segmentsPleins(12.4)).toBe(10);
    expect(segmentsPleins(-1)).toBe(0);
    expect(segmentsPleins(null)).toBe(0);
  });

  it('texte et date', () => {
    expect(formaterTexte('Bureaux')).toBe('Bureaux');
    expect(formaterDate('2026-11-05T02:00:00.000Z')).toBe('05/11/2026');
  });

  it('donnée non renseignée : « N/C », jamais 0', () => {
    for (const formater of [
      formaterTaux,
      formaterCapitalisation,
      formaterMontant,
      formaterTexte,
      formaterDate,
    ]) {
      expect(formater(null)).toBe(NON_COMMUNIQUE);
      expect(formater(undefined)).toBe('N/C');
      expect(formater('')).toBe('N/C');
    }
  });
});
