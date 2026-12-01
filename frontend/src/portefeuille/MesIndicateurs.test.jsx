import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import MesIndicateurs from './MesIndicateurs.jsx';

afterEach(cleanup);

const SCPIS = [
  {
    scpiId: 1,
    scpiNom: 'SCPI A',
    gerant: 'Gestion',
    frequence: 'Trimestrielle',
    montantInvesti: 17000,
    dossiers: [{ revenuMensuel: 70, jouissanceLe: '2026-08-01' }],
  },
];

// Espaces insécables des montants (17 000 €) remplacées par des espaces simples
const texte = (libelle) =>
  screen.getByText(libelle).closest('li').textContent.replace(/[  ]/g, ' ');

describe('Bloc « Mes indicateurs » (US-19, SCPI-272)', () => {
  it('affiche les trois indicateurs du modèle C', () => {
    render(<MesIndicateurs scpis={SCPIS} aujourdHui="2026-11-17" />);
    expect(texte('Montant total investi')).toContain('17 000 €');
    expect(texte('Revenus mensuels')).toContain('70,00 €');
    expect(texte('Revenus mensuels')).toContain('Octobre 2026 · avant fiscalité');
    expect(texte('Revenus versés')).toContain('140,00 €');
    expect(texte('Revenus versés')).toContain('En attente de versement : 70,00 €');
  });
});
