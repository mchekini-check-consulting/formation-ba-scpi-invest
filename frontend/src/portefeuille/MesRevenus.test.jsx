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
    dossiers: [{ revenuMensuel: 70, jouissanceLe: '2025-11-01' }],
  },
  {
    scpiId: 2,
    gerant: 'Gestion',
    dossiers: [{ revenuMensuel: 40, jouissanceLe: '2026-02-01' }],
  },
];
// Revenus réellement reçus (US-18) : 268,50 €
const RECUS = [
  { verseLe: '2026-03-10', montant: 70 },
  { verseLe: '2026-03-31', montant: 80 },
  { verseLe: '2026-06-30', montant: 118.5 },
];

function afficher(props = {}) {
  render(
    <MesRevenus
      scpis={SCPIS}
      versements={RECUS}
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
      'Total acquis estimé1 200 €',
      'Total versé brut268,50 €',
      'Total versé net estimé141,77 €',
      'Reste à verser estimé931,50 €',
    ]);
    expect(screen.getByRole('img', { name: 'Versé chaque mois, brut et net' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Cumul des revenus' })).toBeTruthy();
    expect(
      screen.getByText((t) => t.replaceAll(/\s/g, ' ') === 'dont 141,77 € net estimé'),
    ).toBeTruthy();
  });

  it('détail d’un mois au survol : versé brut, net estimé et acquis estimé', () => {
    afficher();
    const titres = [...document.querySelectorAll('title')].map((t) =>
      t.textContent.replaceAll(/\s/g, ' '),
    );
    expect(titres).toContain(
      'mars 2026 : versé brut 150 €, versé net estimé 79,20 €, acquis estimé 110 €',
    );
    expect(titres).toContain(
      'octobre 2026 : cumul acquis estimé 1 200 €, cumul versé 268,50 €, cumul versé net estimé 141,77 €',
    );
  });

  it('versement reçu ce mois-ci : la période va jusqu’au mois en cours', () => {
    afficher({ versements: [...RECUS, { verseLe: '2026-11-05', montant: 30 }] });
    expect(
      screen.getByRole('heading', { name: 'Mes revenus · de novembre 2025 à novembre 2026' }),
    ).toBeTruthy();
    expect(chiffres()[1]).toBe('Total versé brut298,50 €');
  });

  it('net inconnu (estimation indisponible) : brut et acquis seulement', () => {
    afficher({ partNette: null });
    expect(chiffres()[2]).toBe('Total versé net estiméNon communiqué');
    expect(screen.queryByText('Versé net estimé')).toBeNull();
    expect(screen.getByText('versés')).toBeTruthy();
  });

  it('revenus reçus inconnus (chargement, erreur) : acquis estimé seulement, pas de 0 € versé', () => {
    afficher({ versements: null });
    expect(chiffres()).toEqual([
      'Total acquis estimé1 200 €',
      'Total versé brutNon communiqué',
      'Total versé net estiméNon communiqué',
      'Reste à verser estiméNon communiqué',
    ]);
    expect(screen.queryByText('Versé brut')).toBeNull();
    expect(screen.queryByText('Cumul versé')).toBeNull();
    expect(screen.getByText('Acquis estimé')).toBeTruthy();
  });

  it('beaucoup de mois : un libellé de mois sur deux sous l’axe', () => {
    afficher({ aujourdHui: '2027-12-10' });
    const svg = screen.getByRole('img', { name: 'Cumul des revenus' });
    const libelles = [...svg.querySelectorAll('text')].filter((t) => /\d{2}$/.test(t.textContent));
    expect(libelles.map((t) => t.textContent)).toContain('nov. 25');
    expect(libelles.map((t) => t.textContent)).not.toContain('déc. 25');
  });

  it('aucun revenu : message de la story', () => {
    afficher({ scpis: [], versements: [] });
    expect(screen.getByRole('heading', { name: 'Mes revenus' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(AUCUN_REVENU);
  });
});
