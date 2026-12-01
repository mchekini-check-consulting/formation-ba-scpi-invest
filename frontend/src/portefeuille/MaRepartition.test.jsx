import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import MaRepartition from './MaRepartition.jsx';

afterEach(cleanup);

// Carte du monde jamais chargée : seule la légende est vérifiée ici
const sansCarte = () => new Promise(() => {});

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
    render(<MaRepartition chargerMonde={sansCarte} scpis={SCPIS} />);
    expect(screen.getByRole('heading', { name: 'Ma répartition' })).toBeTruthy();
    expect(lignes('Répartition géographique')).toEqual(['France80 %8 000 €', 'Espagne20 %2 000 €']);
    expect(lignes('Répartition sectorielle')).toEqual(['Bureaux100 %6 000 €']);
  });

  it('maquette H : chiffres clés au-dessus des graphiques', () => {
    render(<MaRepartition chargerMonde={sansCarte} scpis={SCPIS} />);
    expect(lignes('Chiffres clés de la répartition')).toEqual([
      'Investi (actif)10 000 €',
      'Premier paysFrance · 80 %',
      'Premier secteurBureaux · 100 %',
      'Hors de France20 % · 2 000 €',
    ]);
    expect(lignes('Échelle des couleurs de la carte')).toEqual([
      '25 % et plus',
      '10 à 25 %',
      '5 à 10 %',
      'moins de 5 %',
    ]);
  });

  it('pastille devant chaque pays, de la couleur du pays sur la carte', () => {
    render(<MaRepartition chargerMonde={sansCarte} scpis={SCPIS} />);
    const points = [
      ...screen
        .getByRole('list', { name: 'Répartition géographique' })
        .querySelectorAll('.fiche__point'),
    ].map((p) => p.style.background);
    // France 80 % (25 % et plus), Espagne 20 % (10 à 25 %)
    expect(points).toEqual(['rgb(91, 46, 230)', 'rgb(61, 110, 240)']);
  });

  it('signale une SCPI active sans répartition connue', () => {
    render(<MaRepartition chargerMonde={sansCarte} scpis={SCPIS} />);
    expect(
      screen.getByText('Répartition non communiquée, non prise en compte : Beta'),
    ).toBeTruthy();
  });

  it('affiche « Aucune donnée » sans investissement actif', () => {
    render(<MaRepartition chargerMonde={sansCarte} scpis={[SCPIS[2]]} />);
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toEqual([
      'Aucune donnée',
      'Aucune donnée',
    ]);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText('Investi (actif)')).toBeNull();
  });
});
