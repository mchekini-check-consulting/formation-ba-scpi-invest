import { describe, expect, it } from 'vitest';
import {
  AUCUNE_DONNEE,
  chiffresCles,
  ECHELLE_PAYS,
  repartitionPortefeuille,
} from './repartition.js';

const scpi = (scpiNom, montantInvesti, pays = [], secteurs = []) => ({
  scpiNom,
  montantInvesti,
  pays,
  secteurs,
});

const sansCouleur = ({ parts }) => parts.map(({ nom, part, montant }) => ({ nom, part, montant }));

describe('repartitionPortefeuille (US-22)', () => {
  it('pondère par les montants investis (scénario « répartition pondérée »)', () => {
    const scpis = [
      scpi('Alpha', 6000, [{ pays: 'France', pourcentage: 100 }]),
      scpi('Beta', 4000, [
        { pays: 'France', pourcentage: 50 },
        { pays: 'Espagne', pourcentage: 50 },
      ]),
    ];
    expect(sansCouleur(repartitionPortefeuille(scpis, 'pays'))).toEqual([
      { nom: 'France', part: 80, montant: 8000 },
      { nom: 'Espagne', part: 20, montant: 2000 },
    ]);
  });

  it('ignore une SCPI sans investissement actif (scénario « dossier non actif ignoré »)', () => {
    const scpis = [
      scpi('Alpha', 6000, [{ pays: 'France', pourcentage: 100 }]),
      scpi('Gamma', 0, [{ pays: 'Italie', pourcentage: 100 }]),
    ];
    const { parts, sansRepartition } = repartitionPortefeuille(scpis, 'pays');
    expect(parts.map((p) => p.nom)).toEqual(['France']);
    expect(sansRepartition).toEqual([]);
  });

  it('utilise le nom affiché des pays et le libellé des secteurs', () => {
    const scpis = [
      scpi(
        'Alpha',
        1000,
        [{ pays: 'Gde Bretagne', pourcentage: 100 }],
        [
          { secteur: 'Bureaux', pourcentage: 70 },
          { secteur: 'Santé', pourcentage: 30 },
        ],
      ),
    ];
    expect(repartitionPortefeuille(scpis, 'pays').parts[0].nom).toBe('Royaume-Uni');
    expect(sansCouleur(repartitionPortefeuille(scpis, 'secteurs'))).toEqual([
      { nom: 'Bureaux', part: 70, montant: 700 },
      { nom: 'Santé', part: 30, montant: 300 },
    ]);
  });

  it('réunit au-delà de 8 les plus petites parts et « Autres » du référentiel', () => {
    const pays = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((nom, i) => ({
      pays: nom,
      pourcentage: 10 - i * 0.5,
    }));
    pays.push({ pays: 'Autres', pourcentage: 100 - pays.reduce((s, p) => s + p.pourcentage, 0) });
    const { parts } = repartitionPortefeuille([scpi('Alpha', 1000, pays)], 'pays');
    expect(parts).toHaveLength(9);
    expect(parts.map((p) => p.nom).slice(0, 8)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    expect(parts.at(-1)).toMatchObject({ nom: 'Autres', iso: null });
    expect(parts.reduce((s, p) => s + p.part, 0)).toBeCloseTo(100);
  });

  it('exclut et signale une SCPI active sans répartition connue', () => {
    const scpis = [scpi('Alpha', 1000, [{ pays: 'France', pourcentage: 100 }]), scpi('Delta', 500)];
    const { parts, sansRepartition } = repartitionPortefeuille(scpis, 'pays');
    expect(sansCouleur({ parts })).toEqual([{ nom: 'France', part: 100, montant: 1000 }]);
    expect(sansRepartition).toEqual(['Delta']);
  });

  it('ne renvoie aucune part sans investissement actif', () => {
    expect(repartitionPortefeuille([], 'secteurs').parts).toEqual([]);
    expect(repartitionPortefeuille([scpi('Alpha', 0)], 'secteurs').parts).toEqual([]);
    expect(AUCUNE_DONNEE).toBe('Aucune donnée');
  });

  it('pays : code ISO pour la carte et couleur selon la part, comme la fiche', () => {
    const scpis = [
      scpi('Alpha', 1000, [
        { pays: 'France', pourcentage: 94 },
        { pays: 'Espagne', pourcentage: 6 },
      ]),
    ];
    const [france, espagne] = repartitionPortefeuille(scpis, 'pays').parts;
    expect(france).toMatchObject({ iso: 250, couleur: '#5b2ee6' });
    expect(espagne).toMatchObject({ iso: 724, couleur: '#1fb5d1' });
  });

  it('secteurs : une couleur différente par part, « Autres » en gris', () => {
    const secteurs = [
      { secteur: 'Bureaux', pourcentage: 60 },
      { secteur: 'Santé', pourcentage: 30 },
      { secteur: 'Autres', pourcentage: 10 },
    ];
    const [a, b, autres] = repartitionPortefeuille(
      [scpi('Alpha', 1000, [], secteurs)],
      'secteurs',
    ).parts;
    expect(a.couleur).not.toBe(b.couleur);
    expect(autres).toMatchObject({ nom: 'Autres', couleur: '#b4b9c6' });
    expect(a.iso).toBeUndefined();
  });
});

describe('chiffresCles (US-22, maquette H)', () => {
  const scpis = [
    scpi(
      'Alpha',
      6000,
      [{ pays: 'France', pourcentage: 100 }],
      [{ secteur: 'Bureaux', pourcentage: 100 }],
    ),
    scpi('Beta', 4000, [
      { pays: 'France', pourcentage: 50 },
      { pays: 'Espagne', pourcentage: 50 },
    ]),
    scpi('Gamma', 0, [{ pays: 'Italie', pourcentage: 100 }]),
  ];
  const calculer = (liste) =>
    chiffresCles(
      liste,
      repartitionPortefeuille(liste, 'pays'),
      repartitionPortefeuille(liste, 'secteurs'),
    );

  it('montant investi, premier pays et secteur, part hors de France', () => {
    expect(calculer(scpis)).toEqual({
      investi: 10000,
      premierPays: expect.objectContaining({ nom: 'France', part: 80 }),
      premierSecteur: expect.objectContaining({ nom: 'Bureaux', part: 100 }),
      horsFrance: { part: 20, montant: 2000 },
    });
  });

  it('sans investissement actif : rien de connu', () => {
    expect(calculer([scpis[2]])).toEqual({
      investi: 0,
      premierPays: null,
      premierSecteur: null,
      horsFrance: null,
    });
  });

  it('« Autres » seul n’est jamais le premier pays', () => {
    const autres = [scpi('Delta', 1000, [{ pays: 'Autres', pourcentage: 100 }])];
    expect(calculer(autres).premierPays).toBeNull();
    expect(calculer(autres).horsFrance).toEqual({ part: 100, montant: 1000 });
  });

  it('échelle des couleurs de la carte, de la plus foncée à la plus claire', () => {
    expect(ECHELLE_PAYS.map((e) => e.couleur)).toEqual([
      '#5b2ee6',
      '#3d6ef0',
      '#1fb5d1',
      '#6fdcbf',
    ]);
  });
});
