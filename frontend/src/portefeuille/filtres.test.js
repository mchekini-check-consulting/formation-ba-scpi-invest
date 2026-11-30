import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FILTRES_VIDES,
  filtrer,
  groupesActifs,
  jourParis,
  memoriserFiltres,
  nombreFiltresActifs,
  options,
  oublierFiltres,
  phraseRecherche,
  relireFiltres,
} from './filtres.js';

const AUJOURDHUI = '2026-11-29';
let prochainId = 1;
const dossier = (valeurs) => ({
  id: prochainId++,
  demandeLe: '2026-06-10T10:00:00.000Z',
  mode: 'ponctuel',
  type: 'pleine_propriete',
  nombreParts: 10,
  montant: 2000,
  statut: 'investissement_actif',
  jouissanceLe: '2026-08-01',
  revenuMensuel: 10,
  ...valeurs,
});
const scpi = (valeurs) => ({
  scpiId: prochainId++,
  scpiNom: 'SCPI',
  gerant: 'Gérant',
  pays: [{ pays: 'France', pourcentage: 100 }],
  secteurs: [{ secteur: 'Bureaux', pourcentage: 100 }],
  ...valeurs,
});
const avec = (valeurs) => ({ ...FILTRES_VIDES, ...valeurs });
// Espaces insécables des montants (format français) ramenées à des espaces simples
const espaces = (texte) => texte.replace(/\s/g, ' ');
const ids = (scpis) => scpis.flatMap((s) => s.dossiers.map((d) => d.id));

// Critère d'acceptation : 3 dossiers actifs, 1 refusé, 1 accepté en attente de paiement
const actifs = [dossier(), dossier({ montant: 3000 }), dossier({ montant: 5000 })];
const refuse = dossier({ statut: 'refusee', revenuMensuel: 0, jouissanceLe: null });
const enAttente = dossier({
  statut: 'acceptee_attente_paiement',
  revenuMensuel: 0,
  jouissanceLe: null,
});
const PORTEFEUILLE = [
  scpi({ scpiNom: 'Alpha', dossiers: [...actifs.slice(0, 2), refuse] }),
  scpi({ scpiNom: 'Beta', dossiers: [actifs[2], enAttente] }),
];

describe('filtres du portefeuille (US-24, SCPI-271)', () => {
  it('scénario « filtre par statut » : seul le dossier refusé, 0 € investi', () => {
    const resultat = filtrer(PORTEFEUILLE, avec({ statuts: ['refusee'] }), AUJOURDHUI);
    expect(ids(resultat)).toEqual([refuse.id]);
    expect(resultat[0]).toMatchObject({
      scpiNom: 'Alpha',
      nombreDossiers: 1,
      montantInvesti: 0,
      nombreParts: 0,
      revenusMensuels: 0,
    });
  });

  it('plusieurs statuts cochés : l’un ou l’autre (OU)', () => {
    const resultat = filtrer(
      PORTEFEUILLE,
      avec({ statuts: ['refusee', 'acceptee_attente_paiement'] }),
      AUJOURDHUI,
    );
    expect(ids(resultat).sort()).toEqual([refuse.id, enAttente.id].sort());
  });

  it('scénario « encours uniquement » : les 3 dossiers actifs, chiffres recalculés', () => {
    const resultat = filtrer(PORTEFEUILLE, avec({ encours: true }), AUJOURDHUI);
    expect(ids(resultat).sort()).toEqual(actifs.map((d) => d.id).sort());
    // Tri par montant investi décroissant : Alpha 5 000 €, Beta 5 000 € → ordre alphabétique
    expect(resultat.map((s) => [s.scpiNom, s.montantInvesti, s.revenusMensuels])).toEqual([
      ['Alpha', 5000, 20],
      ['Beta', 5000, 10],
    ]);
  });

  it('scénario « cumul de filtres » : pleine propriété ET versement programmé', () => {
    const cible = dossier({ mode: 'programme' });
    const portefeuille = [
      scpi({
        dossiers: [
          cible,
          dossier({ mode: 'ponctuel' }),
          dossier({ type: 'nue_propriete', mode: 'programme' }),
        ],
      }),
    ];
    const resultat = filtrer(
      portefeuille,
      avec({ types: ['pleine_propriete'], modes: ['programme'] }),
      AUJOURDHUI,
    );
    expect(ids(resultat)).toEqual([cible.id]);
  });

  it('scénario « exposition » : étranger retient la SCPI exposée même partiellement', () => {
    const mixte = dossier();
    const france = dossier();
    const portefeuille = [
      scpi({
        scpiNom: 'Mixte',
        pays: [
          { pays: 'France', pourcentage: 70 },
          { pays: 'Allemagne', pourcentage: 30 },
        ],
        dossiers: [mixte],
      }),
      scpi({ scpiNom: 'France', dossiers: [france] }),
    ];
    expect(ids(filtrer(portefeuille, avec({ localisation: 'etranger' }), AUJOURDHUI))).toEqual([
      mixte.id,
    ]);
    expect(ids(filtrer(portefeuille, avec({ localisation: 'france' }), AUJOURDHUI)).sort()).toEqual(
      [mixte.id, france.id].sort(),
    );
    expect(ids(filtrer(portefeuille, avec({ pays: ['Allemagne'] }), AUJOURDHUI))).toEqual([
      mixte.id,
    ]);
  });

  it('secteur, SCPI et société de gestion', () => {
    const logistique = dossier();
    const portefeuille = [
      scpi({
        scpiId: 1,
        gerant: 'Corum AM',
        secteurs: [
          { secteur: 'Bureaux', pourcentage: 60 },
          { secteur: 'Logistique', pourcentage: 40 },
        ],
        dossiers: [logistique],
      }),
      scpi({ scpiId: 2, gerant: null, dossiers: [dossier()] }),
    ];
    expect(ids(filtrer(portefeuille, avec({ secteurs: ['Logistique'] }), AUJOURDHUI))).toEqual([
      logistique.id,
    ]);
    expect(ids(filtrer(portefeuille, avec({ scpis: [1] }), AUJOURDHUI))).toEqual([logistique.id]);
    expect(ids(filtrer(portefeuille, avec({ gerants: ['Corum AM'] }), AUJOURDHUI))).toEqual([
      logistique.id,
    ]);
  });

  it('période de souscription : bornes incluses, date de la demande à l’heure de Paris', () => {
    const juin = dossier({ demandeLe: '2026-06-30T22:30:00.000Z' }); // 1er juillet à Paris
    const mai = dossier({ demandeLe: '2026-05-15T10:00:00.000Z' });
    const portefeuille = [scpi({ dossiers: [juin, mai] })];
    expect(ids(filtrer(portefeuille, avec({ du: '2026-07-01' }), AUJOURDHUI))).toEqual([juin.id]);
    expect(ids(filtrer(portefeuille, avec({ au: '2026-05-15' }), AUJOURDHUI))).toEqual([mai.id]);
    expect(filtrer(portefeuille, avec({ du: '2026-05-16', au: '2026-06-30' }), AUJOURDHUI)).toEqual(
      [],
    );
  });

  it('jouissance : en jouissance / pas encore (demandes en cours, jouissance à venir)', () => {
    const enCours = dossier({ jouissanceLe: '2026-08-01' });
    const aVenir = dossier({ jouissanceLe: '2027-01-01', revenuMensuel: 0 });
    const envoyee = dossier({ statut: 'demande_envoyee', jouissanceLe: null, revenuMensuel: 0 });
    const refusee = dossier({ statut: 'refusee', jouissanceLe: null, revenuMensuel: 0 });
    const portefeuille = [scpi({ dossiers: [enCours, aVenir, envoyee, refusee] })];
    expect(ids(filtrer(portefeuille, avec({ jouissance: 'en_jouissance' }), AUJOURDHUI))).toEqual([
      enCours.id,
    ]);
    expect(ids(filtrer(portefeuille, avec({ jouissance: 'pas_encore' }), AUJOURDHUI))).toEqual([
      aVenir.id,
      envoyee.id,
    ]);
  });

  it('tranches de montant (plusieurs : OU) et revenus', () => {
    const petit = dossier({ montant: 999, revenuMensuel: 0 });
    const moyen = dossier({ montant: 1000 });
    const gros = dossier({ montant: 50000 });
    const portefeuille = [scpi({ dossiers: [petit, moyen, gros] })];
    expect(
      ids(filtrer(portefeuille, avec({ tranches: ['moins_1000', 'plus_50000'] }), AUJOURDHUI)),
    ).toEqual([petit.id, gros.id]);
    expect(ids(filtrer(portefeuille, avec({ tranches: ['1000_9999'] }), AUJOURDHUI))).toEqual([
      moyen.id,
    ]);
    expect(ids(filtrer(portefeuille, avec({ revenus: 'avec' }), AUJOURDHUI))).toEqual([
      moyen.id,
      gros.id,
    ]);
    expect(ids(filtrer(portefeuille, avec({ revenus: 'sans' }), AUJOURDHUI))).toEqual([petit.id]);
  });

  it('règle 5 : la période d’affichage des revenus ne retire aucun dossier', () => {
    const resultat = filtrer(PORTEFEUILLE, avec({ periodeRevenus: '3_mois' }), AUJOURDHUI);
    expect(ids(resultat)).toHaveLength(5);
  });

  it('jour à l’heure de Paris', () => {
    expect(jourParis('2026-12-31T23:30:00.000Z')).toBe('2027-01-01');
  });

  it('règle 6 : nombre de filtres actifs, une pastille par valeur (comme le Catalogue)', () => {
    expect(nombreFiltresActifs(FILTRES_VIDES)).toBe(0);
    expect(
      nombreFiltresActifs(
        avec({
          encours: true,
          statuts: ['refusee', 'demande_recue'],
          du: '2026-01-01',
          au: '2026-02-01',
          periodeRevenus: '3_mois',
        }),
      ),
    ).toBe(5);
    expect(nombreFiltresActifs(avec({ au: '2026-02-01' }))).toBe(1);
    // Le mode seul (sans case cochée) n'est pas un filtre
    expect(nombreFiltresActifs(avec({ modePays: 'tous' }))).toBe(0);
    expect(nombreFiltresActifs(avec({ montant: { min: 1000, max: null } }))).toBe(1);
  });

  it('valeurs proposées : celles de mes dossiers, sans doublon, triées ; bornes du montant', () => {
    expect(
      options([
        scpi({
          scpiId: 1,
          scpiNom: 'Zeta',
          gerant: 'B',
          pays: [
            { pays: 'Espagne', pourcentage: 50 },
            { pays: 'France', pourcentage: 50 },
          ],
          secteurs: [{ secteur: 'Santé', pourcentage: 100 }],
          dossiers: [dossier({ montant: 202 }), dossier({ montant: 12000 })],
        }),
        scpi({ scpiId: 2, scpiNom: 'Alpha', gerant: null, pays: undefined, dossiers: [] }),
      ]),
    ).toEqual({
      scpis: [
        { id: 2, libelle: 'Alpha' },
        { id: 1, libelle: 'Zeta' },
      ],
      gerants: ['B'],
      pays: ['Espagne', 'France'],
      secteurs: ['Bureaux', 'Santé'],
      montant: { min: 202, max: 12000 },
    });
    expect(options([]).montant).toEqual({ min: null, max: null });
  });

  describe('pays et secteur : Au moins un / Tous / Uniquement (règle du Catalogue)', () => {
    // SCPI 70 % France, 30 % Allemagne ; SCPI 80 % France, 20 % Espagne ; SCPI 100 % France
    const mixte = dossier();
    const minoritaire = dossier();
    const france = dossier();
    const portefeuille = [
      scpi({
        pays: [
          { pays: 'France', pourcentage: 70 },
          { pays: 'Allemagne', pourcentage: 30 },
        ],
        dossiers: [mixte],
      }),
      scpi({
        pays: [
          { pays: 'France', pourcentage: 80 },
          { pays: 'Espagne', pourcentage: 20 },
        ],
        dossiers: [minoritaire],
      }),
      scpi({ dossiers: [france] }),
    ];
    const tri = (l) => [...l].sort((a, b) => a - b);
    const pays = (valeurs, modePays) =>
      tri(ids(filtrer(portefeuille, avec({ pays: valeurs, modePays }), AUJOURDHUI)));

    it('au moins un (OU) : une des valeurs est présente, quel que soit son pourcentage', () => {
      expect(pays(['Allemagne', 'Espagne'], 'au-moins-un')).toEqual(
        tri([mixte.id, minoritaire.id]),
      );
    });

    it('tous (ET) : toutes les valeurs sont présentes', () => {
      expect(pays(['France', 'Allemagne'], 'tous')).toEqual([mixte.id]);
    });

    it('uniquement : pays principaux (> 25 %) tous cochés, minoritaires ignorés', () => {
      // Espagne 20 % ignorée : la 2e SCPI est « uniquement France »
      expect(pays(['France'], 'uniquement')).toEqual(tri([minoritaire.id, france.id]));
      expect(pays(['France', 'Allemagne'], 'uniquement')).toEqual(
        tri([mixte.id, minoritaire.id, france.id]),
      );
      // Aucune valeur principale parmi les cases : non retenue
      expect(pays(['Espagne'], 'uniquement')).toEqual([]);
    });

    it('secteur, même règle', () => {
      const bureaux = dossier();
      const sante = dossier();
      const p = [
        scpi({
          secteurs: [
            { secteur: 'Bureaux', pourcentage: 90 },
            { secteur: 'Santé', pourcentage: 10 },
          ],
          dossiers: [bureaux],
        }),
        scpi({ secteurs: [{ secteur: 'Santé', pourcentage: 100 }], dossiers: [sante] }),
      ];
      const secteurs = (valeurs, modeSecteurs) =>
        ids(filtrer(p, avec({ secteurs: valeurs, modeSecteurs }), AUJOURDHUI));
      expect(secteurs(['Santé'], 'au-moins-un')).toEqual([bureaux.id, sante.id]);
      expect(secteurs(['Santé'], 'uniquement')).toEqual([sante.id]);
      expect(secteurs(['Bureaux', 'Santé'], 'tous')).toEqual([bureaux.id]);
    });
  });

  it('curseur de montant : bornes incluses (US-10b), cumulé aux tranches', () => {
    const petit = dossier({ montant: 500 });
    const moyen = dossier({ montant: 2000 });
    const gros = dossier({ montant: 8000 });
    const portefeuille = [scpi({ dossiers: [petit, moyen, gros] })];
    const montant = (min, max, tranches = []) =>
      ids(filtrer(portefeuille, avec({ montant: { min, max }, tranches }), AUJOURDHUI));
    expect(montant(500, 2000)).toEqual([petit.id, moyen.id]);
    expect(montant(2000, null)).toEqual([moyen.id, gros.id]);
    expect(montant(null, 7999)).toEqual([petit.id, moyen.id]);
    expect(montant(null, 2000, ['1000_9999'])).toEqual([moyen.id]);
  });

  it('pastilles des filtres actifs : libellés, groupes, mode, retrait d’une valeur', () => {
    const filtres = avec({
      encours: true,
      statuts: ['refusee'],
      scpis: [7],
      gerants: ['Corum AM'],
      types: ['usufruit'],
      modes: ['programme'],
      du: '2026-01-01',
      periodeRevenus: 'annee_civile',
      jouissance: 'en_jouissance',
      localisation: 'france',
      pays: ['Espagne', 'France'],
      modePays: 'uniquement',
      secteurs: ['Santé'],
      tranches: ['plus_50000'],
      montant: { min: 1000, max: 25000 },
      revenus: 'sans',
    });
    const groupes = groupesActifs(filtres, { scpis: [{ id: 7, libelle: 'Alpha' }] });
    expect(
      groupes.map((g) => [g.court ?? null, g.pastilles.map((p) => espaces(p.libelle))]),
    ).toEqual([
      [null, ['Encours uniquement']],
      ['Statut', ['Refusée']],
      ['SCPI', ['Alpha']],
      ['Gestion', ['Corum AM']],
      ['Type', ['Usufruit']],
      ['Mode', ['Versement programmé']],
      [null, ['Souscrit du 01/01/2026']],
      [null, ['Revenus : Année civile']],
      [null, ['En jouissance']],
      [null, ['France']],
      ['Pays', ['Espagne', 'France']],
      ['Secteur', ['Santé']],
      ['Tranche', ['≥ 50 000 €']],
      [null, ['Montant : 1 000 € à 25 000 €']],
      [null, ['Ne générant pas de revenus']],
    ]);
    expect(groupes.find((g) => g.id === 'pays').mode.code).toBe('uniquement');
    expect(groupes.find((g) => g.id === 'secteurs').mode.code).toBe('au-moins-un');
    expect(nombreFiltresActifs(filtres)).toBe(16);
    // Retirer « Espagne » garde « France » ; retirer la période vide les deux dates
    const pays = groupes.find((g) => g.id === 'pays');
    expect(pays.pastilles[0].retirer(filtres).pays).toEqual(['France']);
    const periode = groupes.find((g) => g.id === 'souscription').pastilles[0].retirer(filtres);
    expect([periode.du, periode.au, periode.encours]).toEqual(['', '', true]);
    expect(
      groupesActifs(avec({ au: '2026-03-31', montant: { min: 1000, max: null } }), { scpis: [] })
        .flatMap((g) => g.pastilles)
        .map((p) => espaces(p.libelle)),
    ).toEqual(['Souscrit au 31/03/2026', 'Montant : 1 000 € minimum']);
    expect(
      espaces(
        groupesActifs(avec({ montant: { min: null, max: 500 } }), { scpis: [] })[0].pastilles[0]
          .libelle,
      ),
    ).toBe('Montant : 500 € maximum');
    expect(groupesActifs(FILTRES_VIDES, { scpis: [] })).toEqual([]);
  });

  it('phrase « Votre recherche » : critères reliés par ET, valeurs par OU ou ET', () => {
    const choix = { scpis: [] };
    expect(phraseRecherche(FILTRES_VIDES, choix)).toEqual([]);
    expect(
      phraseRecherche(
        avec({
          encours: true,
          statuts: ['refusee', 'demande_recue', 'demande_envoyee'],
          pays: ['France', 'Allemagne'],
          modePays: 'tous',
          secteurs: ['Santé'],
          modeSecteurs: 'uniquement',
        }),
        choix,
      ),
    ).toEqual([
      ['Encours uniquement'],
      ['Statut : Refusée', ', Demande reçue', ' ', { liaison: 'ou' }, ' Demande envoyée'],
      ['Pays : France', ' ', { liaison: 'et' }, ' Allemagne', ' (tous)'],
      ['Secteur : uniquement Santé'],
    ]);
  });

  describe('filtres gardés le temps de la session (comme le Catalogue)', () => {
    afterEach(() => sessionStorage.clear());

    it('mémorisés puis relus ; oubliés à la déconnexion', () => {
      const filtres = avec({ statuts: ['refusee'], montant: { min: 10, max: null } });
      memoriserFiltres(filtres);
      expect(relireFiltres()).toEqual(filtres);
      oublierFiltres();
      expect(relireFiltres()).toEqual(FILTRES_VIDES);
    });

    it('valeur illisible ou d’un ancien format : filtres vides ; nouveaux filtres complétés', () => {
      sessionStorage.setItem('scpi-invest.portefeuille.filtres', '{pas du json');
      expect(relireFiltres()).toEqual(FILTRES_VIDES);
      sessionStorage.setItem('scpi-invest.portefeuille.filtres', JSON.stringify({ statuts: 'x' }));
      expect(relireFiltres()).toEqual(FILTRES_VIDES);
      sessionStorage.setItem(
        'scpi-invest.portefeuille.filtres',
        JSON.stringify({ statuts: ['refusee'] }),
      );
      expect(relireFiltres()).toEqual(avec({ statuts: ['refusee'] }));
      sessionStorage.setItem('scpi-invest.portefeuille.filtres', JSON.stringify({ montant: null }));
      expect(relireFiltres()).toEqual(FILTRES_VIDES);
    });

    it('stockage indisponible : aucune erreur', () => {
      const lire = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('indisponible');
      });
      const ecrire = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('indisponible');
      });
      const effacer = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
        throw new Error('indisponible');
      });
      expect(relireFiltres()).toEqual(FILTRES_VIDES);
      expect(() => memoriserFiltres(FILTRES_VIDES)).not.toThrow();
      expect(() => oublierFiltres()).not.toThrow();
      lire.mockRestore();
      ecrire.mockRestore();
      effacer.mockRestore();
    });
  });
});
