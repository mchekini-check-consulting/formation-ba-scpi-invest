import { describe, expect, it } from 'vitest';
import { dernierMoisTermine, indicateurs } from './indicateurs.js';

// Scénario « indicateurs » de la story US-19 (SCPI-272), aujourd'hui le 17/11/2026 :
// 12 000 € à 7,00 % (70 € par mois) jouissance au 01/08/2026 ; 5 000 € à 8,35 % jouissance
// au 01/01/2027 (aucun revenu encore) ; 3 000 € « Acceptée, en attente de paiement »
const scpi = (scpiId, frequence, montantInvesti, ...dossiers) => ({
  scpiId,
  scpiNom: `SCPI ${scpiId}`,
  gerant: 'Gestion',
  frequence,
  montantInvesti,
  dossiers,
});
const A = scpi(1, 'Trimestrielle', 12000, { revenuMensuel: 70, jouissanceLe: '2026-08-01' });
const B = scpi(2, 'Mensuelle', 5000, { revenuMensuel: 0, jouissanceLe: '2027-01-01' });
const C = scpi(3, 'Mensuelle', 0, { revenuMensuel: 0, jouissanceLe: null });
const AUJOURDHUI = '2026-11-17';

describe('Indicateurs du portefeuille (US-19, SCPI-272)', () => {
  it('scénario de la story : investi, revenus mensuels, revenus versés', () => {
    expect(indicateurs([A, B, C], AUJOURDHUI)).toEqual({
      investi: 17000,
      mois: '2026-10',
      revenusMensuels: 70,
      // trimestrielle : août et septembre versés fin septembre, octobre en attente
      verse: 140,
      enAttente: 70,
    });
  });

  it('SCPI mensuelle : tout l’acquis est versé, rien en attente', () => {
    const M = scpi(4, 'Mensuelle', 12000, { revenuMensuel: 70, jouissanceLe: '2026-08-01' });
    expect(indicateurs([M], AUJOURDHUI)).toMatchObject({ verse: 210, enAttente: 0 });
  });

  it('aucun revenu encore : 0 € partout sauf l’investi', () => {
    expect(indicateurs([B, C], AUJOURDHUI)).toEqual({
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
