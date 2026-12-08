import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { chargerMonde } from '../fiche/carte.js';
import { couleurPays } from '../fiche/donnees.js';
import MaRepartition from './MaRepartition.jsx';

const monde = await chargerMonde();

afterEach(cleanup);

const SCPIS = [
  {
    scpiNom: 'Alpha',
    montantInvesti: 6000,
    pays: [{ pays: 'France', pourcentage: 100 }],
    secteurs: [{ secteur: 'Bureaux', pourcentage: 100 }],
  },
  {
    scpiNom: 'Beta',
    montantInvesti: 4000,
    pays: [
      { pays: 'France', pourcentage: 50 },
      { pays: 'Espagne', pourcentage: 50 },
    ],
    secteurs: [],
  },
  {
    scpiNom: 'Gamma',
    montantInvesti: 0,
    pays: [{ pays: 'Italie', pourcentage: 100 }],
    secteurs: [{ secteur: 'Santé', pourcentage: 100 }],
  },
];

const lignes = (nom) =>
  within(screen.getByRole('list', { name: nom }))
    .getAllByRole('listitem')
    .map((li) => li.textContent.replaceAll(/\s/g, ' '));

describe('MaRepartition (US-22)', () => {
  it('affiche les deux répartitions avec pourcentage et montant', () => {
    render(<MaRepartition scpis={SCPIS} chargerMonde={() => new Promise(() => {})} />);
    expect(screen.getByRole('heading', { name: 'Ma répartition' })).toBeTruthy();
    expect(lignes('Répartition géographique')).toEqual(['France80 %8 000 €', 'Espagne20 %2 000 €']);
    expect(lignes('Répartition sectorielle')).toEqual(['Bureaux100 %6 000 €']);
  });

  it('maquette H : chiffres clés au-dessus des graphiques', () => {
    render(<MaRepartition scpis={SCPIS} chargerMonde={() => new Promise(() => {})} />);
    expect(lignes('Chiffres clés de la répartition')).toEqual([
      'Investi (actif)10 000 €',
      'Premier paysFrance · 80 %',
      'Premier secteurBureaux · 100 %',
      'Hors de France20 % · 2 000 €',
    ]);
    // AN-50 : plus d'échelle de couleurs par paliers
    expect(screen.queryByRole('list', { name: 'Échelle des couleurs de la carte' })).toBeNull();
  });

  it('pays sur la carte de la fiche (sans étiquette), pastille de la couleur de sa part', async () => {
    render(<MaRepartition scpis={SCPIS} chargerMonde={() => Promise.resolve(monde)} />);
    const carte = await screen.findByText(
      (_, el) => el?.classList?.contains('fiche__carte') ?? false,
    );
    expect(carte.textContent).toBe('');
    expect(
      [...carte.querySelectorAll('.simulation__pays')].map((p) => p.dataset.iso).sort(),
    ).toEqual(['250', '724']);
    const points = [
      ...screen
        .getByRole('list', { name: 'Répartition géographique' })
        .querySelectorAll('.fiche__point'),
    ].map((p) => p.style.background);
    // Couleur selon la part, comme la carte de la fiche
    const rgb = (hex) =>
      `rgb(${hex
        .slice(1)
        .match(/../g)
        .map((h) => parseInt(h, 16))
        .join(', ')})`;
    expect(points).toEqual([rgb(couleurPays(80)), rgb(couleurPays(20))]);
    // Camembert pour les secteurs seulement
    expect(document.querySelectorAll('.fiche__camembert')).toHaveLength(1);
  });

  it('signale une SCPI active sans répartition connue', () => {
    render(<MaRepartition scpis={SCPIS} chargerMonde={() => new Promise(() => {})} />);
    expect(
      screen.getByText('Répartition non communiquée, non prise en compte : Beta'),
    ).toBeTruthy();
  });

  it('affiche « Aucune donnée » sans investissement actif', () => {
    render(<MaRepartition scpis={[SCPIS[2]]} chargerMonde={() => new Promise(() => {})} />);
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toEqual([
      'Aucune donnée',
      'Aucune donnée',
    ]);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText('Investi (actif)')).toBeNull();
  });
});
