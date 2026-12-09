import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import MesIndicateurs from './MesIndicateurs.jsx';

afterEach(cleanup);

const SCPIS = [
  {
    scpiId: 1,
    scpiNom: 'SCPI A',
    gerant: 'Gestion',
    montantInvesti: 17000,
    dossiers: [{ revenuMensuel: 70, jouissanceLe: '2026-08-01' }],
  },
];
// Revenus réellement reçus (US-18)
const RECUS = [{ verseLe: '2026-10-05', montant: 140 }];

// Espaces insécables des montants (17 000 €) remplacées par des espaces simples
const texte = (libelle) =>
  screen.getByText(libelle).closest('li').textContent.replaceAll(/\s/g, ' ');

describe('Bloc « Mes indicateurs » (US-19, SCPI-272)', () => {
  it('affiche les trois indicateurs : versé réel, acquis libellé « estimé »', () => {
    render(<MesIndicateurs scpis={SCPIS} versements={RECUS} aujourdHui="2026-11-17" />);
    expect(texte('Montant total investi')).toContain('17 000 €');
    expect(texte('Revenus mensuels estimés')).toContain('70,00 €');
    expect(texte('Revenus mensuels estimés')).toContain('Octobre 2026 · avant fiscalité');
    expect(texte('Revenus versés')).toContain('140,00 €');
    expect(texte('Revenus versés')).toContain('En attente de versement (estimé) : 70,00 €');
  });

  it('revenus reçus inconnus : « Non communiqué », jamais 0 €', () => {
    render(<MesIndicateurs scpis={SCPIS} versements={null} aujourdHui="2026-11-17" />);
    expect(texte('Revenus mensuels estimés')).toContain('70,00 €');
    expect(texte('Revenus versés')).toContain('Non communiqué');
    expect(texte('Revenus versés')).toContain('En attente de versement (estimé) : Non communiqué');
    expect(texte('Revenus versés')).not.toContain('0,00 €');
  });
});
