import { describe, expect, it } from 'vitest';
import { dernierMoisTermine, indicateurs } from './indicateurs.js';

// Scénario « indicateurs » de la story US-19 (SCPI-272), aujourd'hui le 17/11/2026 :
// 12 000 € à 7,00 % (70 € par mois) jouissance au 01/08/2026 ; 5 000 € à 8,35 % jouissance
// au 01/01/2027 (aucun revenu encore) ; 3 000 € « Acceptée, en attente de paiement ».
// Revenus versés : revenus réellement reçus (US-18).
const scpi = (scpiId, montantInvesti, ...dossiers) => ({
  scpiId,
  scpiNom: `SCPI ${scpiId}`,
  gerant: 'Gestion',
  montantInvesti,
  dossiers,
});
const A = scpi(1, 12000, { revenuMensuel: 70, jouissanceLe: '2026-08-01' });
const B = scpi(2, 5000, { revenuMensuel: 0, jouissanceLe: '2027-01-01' });
const C = scpi(3, 0, { revenuMensuel: 0, jouissanceLe: null });
const AUJOURDHUI = '2026-11-17';

describe('Indicateurs du portefeuille (US-19, SCPI-272)', () => {
  it('investi, revenus mensuels estimés, revenus réellement versés', () => {
    expect(indicateurs([A, B, C], [{ verseLe: '2026-10-05', montant: 138.2 }], AUJOURDHUI)).toEqual(
      {
        investi: 17000,
        mois: '2026-10',
        revenusMensuels: 70,
        verse: 138.2,
        // août, septembre et octobre acquis (210 €), 138,20 € reçus
        enAttente: 71.8,
      },
    );
  });

  it('versement reçu ce mois-ci : compté dans le versé, le mois estimé reste le dernier terminé', () => {
    const recus = [
      { verseLe: '2026-10-05', montant: 138.2 },
      { verseLe: '2026-11-10', montant: 70 },
    ];
    expect(indicateurs([A], recus, AUJOURDHUI)).toMatchObject({
      mois: '2026-10',
      revenusMensuels: 70,
      verse: 208.2,
      enAttente: 1.8,
    });
  });

  it('plus de versé que d’acquis estimé : rien en attente', () => {
    expect(indicateurs([A], [{ verseLe: '2026-10-05', montant: 250 }], AUJOURDHUI)).toMatchObject({
      verse: 250,
      enAttente: 0,
    });
  });

  it('revenus reçus inconnus : versé et en attente non communiqués', () => {
    expect(indicateurs([A], null, AUJOURDHUI)).toMatchObject({
      revenusMensuels: 70,
      verse: null,
      enAttente: null,
    });
  });

  it('aucun revenu encore : 0 € partout sauf l’investi', () => {
    expect(indicateurs([B, C], [], AUJOURDHUI)).toEqual({
      investi: 5000,
      mois: '2026-10',
      revenusMensuels: 0,
      verse: 0,
      enAttente: 0,
    });
  });

  it('dernier mois terminé, y compris en janvier', () => {
    expect(dernierMoisTermine('2026-11-17')).toBe('2026-10');
    expect(dernierMoisTermine('2027-01-03')).toBe('2026-12');
  });
});
