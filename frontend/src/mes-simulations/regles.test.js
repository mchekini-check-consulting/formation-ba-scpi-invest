import { describe, expect, it } from 'vitest';
import { nouvelleLigne } from '../simulation/calculs.js';
import {
  filtrer,
  formaterJour,
  lignesAEnregistrer,
  messageRetirees,
  NOM_MAX,
  nomPropose,
  rouvrir,
  scpisDe,
  TRIS,
  trier,
} from './regles.js';

const IROKO = { id: 1, nom: 'Iroko Zen', demembrement: false, decotes: [] };
const DEMEMBREE = {
  id: 4,
  nom: 'Démembrée',
  demembrement: true,
  decotes: [
    { duree: 5, decote: 20 },
    { duree: 10, decote: 30 },
  ],
};
const NOMS = new Map([
  [1, 'Iroko Zen'],
  [4, 'Épargne Pierre'],
]);
const simulation = (id, nom, creeLe, montant, revenusNetsAn, scpiIds = [1]) => ({
  id,
  nom,
  creeLe,
  montant,
  revenusNetsAn,
  lignes: scpiIds.map((scpiId) => ({ scpiId })),
});
const LISTE = [
  simulation(1, 'Retraite', '2026-11-28T10:00:00Z', 4500, 193.86),
  simulation(2, 'Comparaison', '2026-12-02T10:00:00Z', 610000, 22282.17, [4]),
  simulation(3, 'Avenir', '2026-11-29T10:00:00Z', 6300, null),
];

describe('simulations enregistrées : règles', () => {
  it('date d’enregistrement en heure de Paris', () => {
    expect(formaterJour('2026-12-01T23:30:00Z')).toBe('02/12/2026');
  });

  it('nom proposé à partir des SCPI et de la durée', () => {
    expect(nomPropose([], 10)).toBe('');
    expect(nomPropose([{ nom: 'Activimmo', parts: 1000 }], 10)).toBe(
      'Activimmo 1 000 parts — 10 ans',
    );
    expect(nomPropose([{ nom: 'Activimmo', parts: 1 }], 1)).toBe('Activimmo 1 part — 1 an');
    expect(
      nomPropose(
        [
          { nom: 'Activimmo', parts: 2 },
          { nom: 'Activimmo', parts: 3 },
        ],
        12,
      ),
    ).toBe('Activimmo — 12 ans');
    expect(
      nomPropose(
        [
          { nom: 'Activimmo', parts: 2 },
          { nom: 'Mistral', parts: 3 },
        ],
        15,
      ),
    ).toBe('Activimmo + 1 autre SCPI — 15 ans');
    expect(
      nomPropose(
        [
          { nom: 'A', parts: 2 },
          { nom: 'B', parts: 3 },
          { nom: 'C', parts: 3 },
        ],
        15,
      ),
    ).toBe('A + 2 autres SCPI — 15 ans');
    expect(nomPropose([{ nom: 'x'.repeat(100), parts: 1 }], 10)).toHaveLength(NOM_MAX);
  });

  it('lignes à enregistrer : SCPI choisie et parts valides seulement', () => {
    const lignes = [
      { ...nouvelleLigne(1, '10'), duree: 12 },
      { ...nouvelleLigne(4, '5'), type: 'nue-propriete', dureeDemembrement: 5 },
      { ...nouvelleLigne(1, '10'), dureeDemembrement: 7 },
      nouvelleLigne(null, '3'),
      nouvelleLigne(1, ''),
      nouvelleLigne(1, '0'),
    ];
    expect(lignesAEnregistrer(lignes)).toEqual([
      { scpiId: 1, parts: 10, type: 'pleine-propriete', dureeDemembrement: null, duree: 12 },
      { scpiId: 4, parts: 5, type: 'nue-propriete', dureeDemembrement: 5, duree: 10 },
      { scpiId: 1, parts: 10, type: 'pleine-propriete', dureeDemembrement: null, duree: 10 },
    ]);
  });

  it('réouverture : lignes reconstruites, SCPI disparues retirées', () => {
    const enregistree = {
      lignes: [
        { scpiId: 1, parts: 10, type: 'pleine-propriete', dureeDemembrement: null, duree: 12 },
        { scpiId: 4, parts: 5, type: 'usufruit', dureeDemembrement: 10, duree: 10 },
        { scpiId: 4, parts: 2, type: 'nue-propriete', dureeDemembrement: 7, duree: 15 },
        { scpiId: 1, parts: 3, type: 'nue-propriete', dureeDemembrement: 5, duree: 8 },
        { scpiId: 99, parts: 1, type: 'pleine-propriete', dureeDemembrement: null, duree: 10 },
      ],
    };
    const { lignes, retirees } = rouvrir(enregistree, [IROKO, DEMEMBREE]);
    expect(retirees).toBe(1);
    expect(lignes.map(({ cle: _cle, ...l }) => l)).toEqual([
      { scpi: 1, parts: '10', type: 'pleine-propriete', dureeDemembrement: null, duree: 12 },
      { scpi: 4, parts: '5', type: 'usufruit', dureeDemembrement: 10, duree: 10 },
      // Durée de démembrement disparue du référentiel : la première est reprise
      { scpi: 4, parts: '2', type: 'nue-propriete', dureeDemembrement: 5, duree: 15 },
      // Démembrement plus proposé : pleine propriété
      { scpi: 1, parts: '3', type: 'pleine-propriete', dureeDemembrement: null, duree: 8 },
    ]);
  });

  it('message des SCPI retirées', () => {
    expect(messageRetirees(1)).toBe(
      '1 SCPI de cette simulation n’est plus disponible : elle a été retirée.',
    );
    expect(messageRetirees(2)).toContain('2 SCPI de cette simulation ne sont plus disponibles');
  });

  it('SCPI de la simulation, sans doublon, avec leur nom', () => {
    const s = { lignes: [{ scpiId: 4 }, { scpiId: 1 }, { scpiId: 4 }, { scpiId: 99 }] };
    expect(scpisDe(s, NOMS)).toEqual([
      { id: 4, nom: 'Épargne Pierre' },
      { id: 1, nom: 'Iroko Zen' },
    ]);
  });

  it('recherche dans le nom ou une SCPI, sans tenir compte des accents', () => {
    expect(filtrer(LISTE, '  ', NOMS)).toBe(LISTE);
    expect(filtrer(LISTE, 'retr', NOMS).map((s) => s.id)).toEqual([1]);
    expect(filtrer(LISTE, 'EPARGNE', NOMS).map((s) => s.id)).toEqual([2]);
    expect(filtrer(LISTE, 'iroko', NOMS).map((s) => s.id)).toEqual([1, 3]);
  });

  it('tris : récentes (par défaut), anciennes, nom, montant, revenus', () => {
    const ordre = (code) => trier(LISTE, code).map((s) => s.id);
    expect(TRIS.map((t) => t.code)).toEqual(['recentes', 'anciennes', 'nom', 'montant', 'revenus']);
    expect(ordre('recentes')).toEqual([2, 3, 1]);
    expect(ordre('inconnu')).toEqual([2, 3, 1]);
    expect(ordre('anciennes')).toEqual([1, 3, 2]);
    expect(ordre('nom')).toEqual([3, 2, 1]);
    expect(ordre('montant')).toEqual([2, 3, 1]);
    expect(ordre('revenus')).toEqual([2, 1, 3]);
  });
});
