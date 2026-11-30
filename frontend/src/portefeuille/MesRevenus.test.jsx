import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import MesRevenus from './MesRevenus.jsx';
import { AUCUN_REVENU } from './revenus.js';

afterEach(cleanup);

// Scénario « versé et acquis » de la story (voir revenus.test.js)
const SCPIS = [
  {
    scpiId: 1,
    gerant: 'Gestion',
    frequence: 'Mensuelle',
    dossiers: [{ revenuMensuel: 70, jouissanceLe: '2025-11-01' }],
  },
  {
    scpiId: 2,
    gerant: 'Gestion',
    frequence: 'Trimestrielle',
    dossiers: [{ revenuMensuel: 40, jouissanceLe: '2026-02-01' }],
  },
];

function afficher(props = {}) {
  render(
    <MesRevenus
      scpis={SCPIS}
      aujourdHui="2026-11-17"
      periode="depuis_debut"
      partNette={0.528}
      {...props}
    />,
  );
}

const chiffres = () =>
  within(screen.getByRole('list', { name: 'Totaux de la période' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent.replaceAll(/\s/g, ' '));

describe('Bloc « Mes revenus » (US-23, maquette 2)', () => {
  it('période, 4 chiffres clés et les deux graphes', () => {
    afficher();
    expect(
      screen.getByRole('heading', { name: 'Mes revenus · de novembre 2025 à octobre 2026' }),
    ).toBeTruthy();
    expect(chiffres()).toEqual([
      'Total acquis1 200 €',
      'Total versé brut1 160 €',
      'Total versé net612,48 €',
      'Reste à verser40 €',
    ]);
    expect(screen.getByRole('img', { name: 'Versé chaque mois, brut et net' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumul des revenus' })).toBeTruthy();
    expect(screen.getByText('dont 612,48 € net')).toBeTruthy();
  });

  it('détail d’un mois au survol : versé brut, net et acquis', () => {
    afficher();
    const titres = [...document.querySelectorAll('title')].map((t) =>
      t.textContent.replaceAll(/\s/g, ' '),
    );
    expect(titres).toContain('mars 2026 : versé brut 150 €, versé net 79,20 €, acquis 110 €');
    expect(titres).toContain(
      'octobre 2026 : cumul acquis 1 200 €, cumul versé 1 160 €, cumul versé net 612,48 €',
    );
  });

  it('net inconnu (estimation indisponible) : brut et acquis seulement', () => {
    afficher({ partNette: null });
    expect(chiffres()[2]).toBe('Total versé netNon communiqué');
    expect(screen.queryByText('Versé net')).toBeNull();
    expect(screen.getByText('versés')).toBeTruthy();
  });

  it('beaucoup de mois : un libellé de mois sur deux sous l’axe', () => {
    afficher({ aujourdHui: '2027-12-10' });
    const svg = screen.getByRole('img', { name: 'Cumul des revenus' });
    const libelles = [...svg.querySelectorAll('text')].filter((t) => /\d{2}$/.test(t.textContent));
    expect(libelles.map((t) => t.textContent)).toContain('nov. 25');
    expect(libelles.map((t) => t.textContent)).not.toContain('déc. 25');
  });

  it('aucun revenu : message de la story', () => {
    afficher({ scpis: [] });
    expect(screen.getByRole('heading', { name: 'Mes revenus' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(AUCUN_REVENU);
  });
});
