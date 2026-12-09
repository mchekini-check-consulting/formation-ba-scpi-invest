import { describe, expect, it } from 'vitest';
import {
  lignesEstimation,
  moisCourt,
  moisLong,
  revenusParMois,
  versementsRetenus,
} from './revenus.js';

// Scénario « versé et acquis » de la story US-23 : SCPI M (12 000 € à 7 % : 70 € par mois
// depuis le 01/11/2025), SCPI T (6 000 € à 8 % : 40 € par mois depuis le 01/02/2026),
// aujourd'hui le 17/11/2026. Le versé vient des revenus réellement reçus (US-18).
const scpi = (scpiId, ...dossiers) => ({
  scpiId,
  scpiNom: `SCPI ${scpiId}`,
  gerant: 'Gestion',
  dossiers,
});
const M = scpi(1, { numero: 'BS-2025-000001', revenuMensuel: 70, jouissanceLe: '2025-11-01' });
const T = scpi(2, { numero: 'BS-2026-000002', revenuMensuel: 40, jouissanceLe: '2026-02-01' });
const recu = (verseLe, montant, numeroDossier = 'BS-2025-000001') => ({
  verseLe,
  montant,
  numeroDossier,
});
// Deux versements en mars, un en juin : 268,50 € reçus
const RECUS = [
  recu('2026-03-10', 70),
  recu('2026-03-31', 80, 'BS-2026-000002'),
  recu('2026-06-30', 118.5, 'BS-2026-000002'),
];
const AUJOURDHUI = '2026-11-17';
const ligne = (resultat, code) => resultat.mois.find((m) => m.mois === code);

describe('Revenus mois par mois (US-23, SCPI-270)', () => {
  it('règle 2 : du premier mois ayant produit au dernier mois terminé', () => {
    const { mois } = revenusParMois([M, T], RECUS, AUJOURDHUI);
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
  });

  it('règles 3 et 5 : acquis estimé chaque mois, versé = revenus reçus dans le mois', () => {
    const resultat = revenusParMois([M, T], RECUS, AUJOURDHUI);
    expect(ligne(resultat, '2026-01')).toMatchObject({ verse: 0, acquis: 70 });
    expect(ligne(resultat, '2026-02')).toMatchObject({ verse: 0, acquis: 110 });
    // Mars : les deux versements du mois
    expect(ligne(resultat, '2026-03')).toMatchObject({ verse: 150, acquis: 110 });
    expect(ligne(resultat, '2026-06')).toMatchObject({ verse: 118.5, cumulVerse: 268.5 });
    expect(resultat.mois.at(-1)).toMatchObject({
      verse: 0,
      acquis: 110,
      cumulVerse: 268.5,
      cumulAcquis: 1200,
    });
  });

  it('versement daté du mois en cours : affiché, sans acquis pour ce mois non terminé', () => {
    const recus = [...RECUS, recu('2026-11-05', 30)];
    const { mois } = revenusParMois([M, T], recus, AUJOURDHUI);
    expect(mois).toHaveLength(13);
    expect(mois.at(-1)).toEqual({
      mois: '2026-11',
      verse: 30,
      acquis: 0,
      cumulVerse: 298.5,
      cumulAcquis: 1200,
    });
    // Le total versé est celui de tous les revenus reçus (« Total reçu » de US-18)
    expect(mois.at(-1).cumulVerse).toBe(recus.reduce((t, r) => t + r.montant, 0));
  });

  it('revenus reçus sans revenu estimé (taux inconnu) ou avant le premier mois estimé', () => {
    const sansEstimation = revenusParMois([], [recu('2026-09-20', 12.5)], AUJOURDHUI);
    expect(sansEstimation.mois).toEqual([
      { mois: '2026-09', verse: 12.5, acquis: 0, cumulVerse: 12.5, cumulAcquis: 0 },
      { mois: '2026-10', verse: 0, acquis: 0, cumulVerse: 12.5, cumulAcquis: 0 },
    ]);
    const avant = revenusParMois([T], [recu('2025-12-15', 5)], AUJOURDHUI);
    expect(avant.mois[0]).toMatchObject({ mois: '2025-12', verse: 5, acquis: 0 });
  });

  it('revenus reçus inconnus (chargement, erreur) : versé null, acquis estimé seulement', () => {
    const fin = revenusParMois([M, T], null, AUJOURDHUI, 'depuis_debut', 0.5).mois.at(-1);
    expect(fin).toEqual({
      mois: '2026-10',
      acquis: 110,
      cumulAcquis: 1200,
      acquisNet: 55,
      cumulAcquisNet: 600,
      verse: null,
      cumulVerse: null,
    });
  });

  it('net : chaque montant brut × part nette', () => {
    const fin = revenusParMois([M, T], RECUS, AUJOURDHUI, 'depuis_debut', 0.528).mois.at(-1);
    expect(fin).toMatchObject({
      verseNet: 0,
      acquisNet: 58.08,
      cumulVerseNet: 141.77,
      cumulAcquisNet: 633.6,
    });
    expect(revenusParMois([M], RECUS, AUJOURDHUI).mois[0]).not.toHaveProperty('verseNet');
  });

  it('période d’affichage (filtre US-24) : 3 mois, 12 mois, année civile', () => {
    const premiers = (periode, recus = RECUS) => {
      const { mois } = revenusParMois([M, T], recus, AUJOURDHUI, periode);
      return [mois[0].mois, mois.length, mois.at(-1).cumulVerse];
    };
    expect(premiers('3_mois')).toEqual(['2026-08', 3, 0]);
    expect(premiers('12_mois')).toEqual(['2025-11', 12, 268.5]);
    expect(premiers('annee_civile')).toEqual(['2026-01', 10, 268.5]);
    expect(premiers('depuis_debut')).toEqual(['2025-11', 12, 268.5]);
    // Un versement ce mois-ci décale la fenêtre d'un mois
    expect(premiers('3_mois', [...RECUS, recu('2026-11-05', 30)])).toEqual(['2026-09', 3, 30]);
  });

  it('jouissance après le 1er : revenus à partir du mois suivant', () => {
    const { mois } = revenusParMois(
      [scpi(4, { revenuMensuel: 10, jouissanceLe: '2026-09-15' })],
      [],
      AUJOURDHUI,
    );
    expect(mois.map((m) => m.mois)).toEqual(['2026-10']);
  });

  it('aucun revenu : pas de mois (dossier sans revenu, jouissance à venir ou ce mois-ci)', () => {
    const sans = scpi(5, { revenuMensuel: 0, jouissanceLe: '2025-01-01' });
    const aVenir = scpi(6, { revenuMensuel: 10, jouissanceLe: '2026-11-01' });
    const sansDate = scpi(7, { revenuMensuel: 10, jouissanceLe: null });
    expect(revenusParMois([sans, aVenir, sansDate], [], AUJOURDHUI)).toEqual({ mois: [] });
    expect(revenusParMois([sans, aVenir, sansDate], null, AUJOURDHUI)).toEqual({ mois: [] });
  });

  it('revenus reçus retenus : ceux des dossiers affichés (filtres US-24)', () => {
    expect(versementsRetenus(RECUS, [M, T])).toEqual(RECUS);
    expect(versementsRetenus(RECUS, [T]).map((r) => r.montant)).toEqual([80, 118.5]);
    expect(versementsRetenus(RECUS, [])).toEqual([]);
    expect(versementsRetenus(null, [M, T])).toBeNull();
  });

  it('lignes de l’estimation fiscale : revenu annuel des SCPI du catalogue qui produisent', () => {
    const retiree = { ...scpi(8, { revenuMensuel: 5 }), gerant: null };
    const sansRevenu = scpi(9, { revenuMensuel: 0 }, { jouissanceLe: null });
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
