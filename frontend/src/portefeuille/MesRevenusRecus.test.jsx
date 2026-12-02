import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import MesRevenusRecus from './MesRevenusRecus.jsx';
import { libelleMois, libelleParts, libellePeriode } from './revenus-recus.js';

afterEach(cleanup);

const texte = (element) => element.textContent.replace(/\s/g, ' ');

describe('libellés des revenus reçus (US-18)', () => {
  it('mois et période : « oct. 2026 – déc. 2026 », un seul mois : « déc. 2026 »', () => {
    expect(libelleMois('2026-10')).toBe('oct. 2026');
    expect(libellePeriode({ periodeDebut: '2026-10', periodeFin: '2026-12' })).toBe(
      'oct. 2026 – déc. 2026',
    );
    expect(libellePeriode({ periodeDebut: '2026-12', periodeFin: '2026-12' })).toBe('déc. 2026');
  });

  it('parts au singulier et au pluriel', () => {
    expect(libelleParts(1)).toBe('1 part');
    expect(libelleParts(5)).toBe('5 parts');
  });
});

describe('bloc « Revenus reçus » (US-18)', () => {
  it('une ligne par versement, dans l’ordre reçu, et le total', () => {
    render(
      <MesRevenusRecus
        total={13.33}
        revenus={[
          {
            id: 2,
            scpiNom: 'Transitions Europe',
            numeroDossier: 'BS-2026-001050',
            periodeDebut: '2026-10',
            periodeFin: '2026-12',
            nombreParts: 5,
            montant: 12.5,
            verseLe: '2027-01-15',
          },
          {
            id: 1,
            scpiNom: 'Iroko Zen',
            numeroDossier: 'BS-2026-001060',
            periodeDebut: '2026-12',
            periodeFin: '2026-12',
            nombreParts: 1,
            montant: 0.83,
            verseLe: '2027-01-10',
          },
        ]}
      />,
    );
    const bloc = screen.getByRole('region', { name: 'Revenus reçus' });
    expect(texte(bloc)).toContain('Total reçu13,33 €');
    const lignes = within(bloc).getAllByRole('row');
    expect(lignes).toHaveLength(3);
    expect(texte(lignes[1])).toBe(
      '15/01/2027Transitions Europeoct. 2026 – déc. 2026BS-2026-0010505 parts12,50 €',
    );
    expect(texte(lignes[2])).toBe('10/01/2027Iroko Zendéc. 2026BS-2026-0010601 part0,83 €');
  });
});
