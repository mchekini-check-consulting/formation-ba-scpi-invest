import { describe, expect, it } from 'vitest';
import { FREQUENCES, lignesEstimation, moisCourt, moisLong, revenusParMois } from './revenus.js';

// Scénario « versé et acquis » de la story US-23 : SCPI M mensuelle (12 000 € à 7 % : 70 € par
// mois depuis le 01/11/2025), SCPI T trimestrielle (6 000 € à 8 % : 40 € par mois depuis le
// 01/02/2026), aujourd'hui le 17/11/2026
const scpi = (scpiId, frequence, ...dossiers) => ({
  scpiId,
  scpiNom: `SCPI ${scpiId}`,
  gerant: 'Gestion',
  frequence,
  dossiers,
});
const M = scpi(1, 'Mensuelle', { revenuMensuel: 70, jouissanceLe: '2025-11-01' });
const T = scpi(2, 'Trimestrielle', { revenuMensuel: 40, jouissanceLe: '2026-02-01' });
const AUJOURDHUI = '2026-11-17';
const ligne = (resultat, code) => resultat.mois.find((m) => m.mois === code);

describe('Revenus mois par mois (US-23, SCPI-270)', () => {
  it('règle 2 : du premier mois ayant produit au dernier mois terminé', () => {
    const { mois, frequences } = revenusParMois([M, T], AUJOURDHUI);
    expect(mois.map((m) => m.mois)).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
    expect(frequences.map((f) => f.id)).toEqual(['Mensuelle', 'Trimestrielle']);
  });

  it('règles 3 et 5 : acquis chaque mois, versé en fin de trimestre pour la SCPI T', () => {
    const resultat = revenusParMois([M, T], AUJOURDHUI);
    expect(ligne(resultat, '2026-01')).toMatchObject({ verse: 70, acquis: 70 });
    expect(ligne(resultat, '2026-02')).toMatchObject({
      Mensuelle: 70,
      Trimestrielle: 0,
      verse: 70,
      acquis: 110,
    });
    // Mars : février et mars de la SCPI T (jouissance en février)
    expect(ligne(resultat, '2026-03')).toMatchObject({ Trimestrielle: 80, verse: 150 });
    expect(ligne(resultat, '2026-06')).toMatchObject({ Trimestrielle: 120, verse: 190 });
    // Octobre : acquis de la SCPI T pas encore versé (décembre)
    expect(resultat.mois.at(-1)).toMatchObject({
      verse: 70,
      acquis: 110,
      cumulVerse: 1160,
      cumulAcquis: 1200,
    });
  });

  it('net : chaque montant brut × part nette', () => {
    const fin = revenusParMois([M, T], AUJOURDHUI, 'depuis_debut', 0.528).mois.at(-1);
    expect(fin).toMatchObject({
      verseNet: 36.96,
      acquisNet: 58.08,
      cumulVerseNet: 612.48,
      cumulAcquisNet: 633.6,
    });
    expect(revenusParMois([M], AUJOURDHUI).mois[0]).not.toHaveProperty('verseNet');
  });

  it('période d’affichage (filtre US-24) : 3 mois, 12 mois, année civile', () => {
    const premiers = (periode) => {
      const { mois } = revenusParMois([M, T], AUJOURDHUI, periode);
      return [mois[0].mois, mois.length, mois.at(-1).cumulVerse];
    };
    expect(premiers('3_mois')).toEqual(['2026-08', 3, 330]); // 70 + 190 + 70
    expect(premiers('12_mois')).toEqual(['2025-11', 12, 1160]);
    expect(premiers('annee_civile')).toEqual(['2026-01', 10, 1020]);
    expect(premiers('depuis_debut')).toEqual(['2025-11', 12, 1160]);
  });

  it('fréquences : fin de chaque période ; inconnue = trimestrielle', () => {
    const versements = (frequence) =>
      revenusParMois(
        [scpi(3, frequence, { revenuMensuel: 10, jouissanceLe: '2025-01-01' })],
        '2026-01-05',
      )
        .mois.filter((m) => m.verse > 0)
        .map((m) => `${m.mois}:${m.verse}`);
    expect(versements('Bimestrielle')).toEqual([
      '2025-02:20',
      '2025-04:20',
      '2025-06:20',
      '2025-08:20',
      '2025-10:20',
      '2025-12:20',
    ]);
    expect(versements('Semestrielle')).toEqual(['2025-06:60', '2025-12:60']);
    expect(versements('Annuelle')).toEqual(['2025-12:120']);
    expect(versements(null)).toEqual(['2025-03:30', '2025-06:30', '2025-09:30', '2025-12:30']);
    expect(FREQUENCES.map((f) => f.mois)).toEqual([1, 2, 3, 6, 12]);
  });

  it('jouissance après le 1er : revenus à partir du mois suivant', () => {
    const { mois } = revenusParMois(
      [scpi(4, 'Mensuelle', { revenuMensuel: 10, jouissanceLe: '2026-09-15' })],
      AUJOURDHUI,
    );
    expect(mois.map((m) => m.mois)).toEqual(['2026-10']);
  });

  it('aucun revenu : pas de mois (dossier sans revenu, jouissance à venir ou ce mois-ci)', () => {
    const sans = scpi(5, 'Mensuelle', { revenuMensuel: 0, jouissanceLe: '2025-01-01' });
    const aVenir = scpi(6, 'Mensuelle', { revenuMensuel: 10, jouissanceLe: '2026-11-01' });
    const sansDate = scpi(7, 'Mensuelle', { revenuMensuel: 10, jouissanceLe: null });
    expect(revenusParMois([sans, aVenir, sansDate], AUJOURDHUI)).toEqual({
      mois: [],
      frequences: [],
    });
  });

  it('lignes de l’estimation fiscale : revenu annuel des SCPI du catalogue qui produisent', () => {
    const retiree = { ...scpi(8, 'Mensuelle', { revenuMensuel: 5 }), gerant: null };
    const sansRevenu = scpi(9, 'Mensuelle', { revenuMensuel: 0 }, { jouissanceLe: null });
    expect(lignesEstimation([M, T, retiree, sansRevenu])).toEqual([
      { scpiId: 1, revenuAnnuel: 840 },
      { scpiId: 2, revenuAnnuel: 480 },
    ]);
  });

  it('libellés des mois', () => {
    expect(moisCourt('2025-11')).toBe('nov. 25');
    expect(moisLong('2026-10')).toBe('octobre 2026');
  });
});
