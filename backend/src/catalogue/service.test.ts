import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../logging/http-error.js';
import { avecContexte, type ContexteRequete } from '../logging/logger.js';
import { AUCUN_FILTRE } from './filtres.js';
import { type ScpiCatalogue, TAILLE_PAGE, creerCatalogueService } from './service.js';
import { TRI_PAR_DEFAUT } from './tri.js';

const SCPI: ScpiCatalogue = {
  id: 1,
  nom: 'Pierre Plus',
  gerant: 'Gestion & Co',
  tauxDistribution: 5.1,
  capitalisation: 289000000,
  categorie: 'Bureaux',
  zoneGeographique: 'France',
  minimumSouscription: 1090,
  cashback: 5,
};

const VALEURS = {
  categories: ['Bureaux', 'Santé'],
  pays: ['Espagne', 'France'],
  gerants: ['Gestion & Co'],
  taux: { min: 2.26, max: 8.35 },
  prix: { min: 168, max: 1664 },
  frais: { min: 0, max: 12 },
  minimum: { min: 180, max: 10200 },
  cashbacks: [0, 3],
  // AN-16 : aucune SCPI entre 500 M€ et 3 Md€
  tranchesCapitalisation: ['moins-100m', '100m-500m', 'plus-3md'],
};

const MAJ = new Date('2026-11-05T02:00:00Z');

// Nom et société de gestion des SCPI qui satisfont les filtres (recherche)
const CANDIDATS = [
  { id: 1, nom: 'Pierre Plus', gerant: 'Gestion & Co' },
  { id: 2, nom: 'Rivoli Avenir', gerant: null },
  { id: 3, nom: 'Upéka', gerant: 'Corum' },
];

function preparer(total = 30, scpis = [SCPI], misAJourLe: Date | null = MAJ) {
  const depot = {
    compter: vi.fn().mockResolvedValue(total),
    lister: vi.fn().mockResolvedValue(scpis),
    dateDernierImport: vi.fn().mockResolvedValue(misAJourLe),
    valeursFiltres: vi.fn().mockResolvedValue(VALEURS),
    candidatsRecherche: vi.fn().mockResolvedValue(CANDIDATS),
    cartesRecherche: vi.fn().mockResolvedValue([SCPI]),
  };
  const service = creerCatalogueService(depot, () => new Date('2026-11-06T10:00:00Z'));
  return { service, depot };
}

async function erreurDe(promesse: Promise<unknown>): Promise<HttpError> {
  const err = await promesse.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

describe('CatalogueService (US-08)', () => {
  it('scénario 1 : première page de 12 SCPI, taux N-1, total et date de mise à jour', async () => {
    const { service, depot } = preparer();
    expect(await service.lister()).toEqual({
      scpis: [SCPI],
      total: 30,
      page: 1,
      taillePage: 12,
      nombrePages: 3,
      anneeTaux: 2025,
      misAJourLe: MAJ,
    });
    expect(TAILLE_PAGE).toBe(12);
    expect(depot.lister).toHaveBeenCalledWith(2025, 12, 0, AUCUN_FILTRE, TRI_PAR_DEFAUT);
    expect(depot.compter).toHaveBeenCalledWith(2025, AUCUN_FILTRE);
  });

  it('page demandée (texte de l’URL) : décalage de 12 par page', async () => {
    const { service, depot } = preparer();
    expect((await service.lister('3')).page).toBe(3);
    expect(depot.lister).toHaveBeenCalledWith(2025, 12, 24, AUCUN_FILTRE, TRI_PAR_DEFAUT);
  });

  it('page vide dans l’URL : première page', async () => {
    const { service, depot } = preparer();
    await service.lister('');
    expect(depot.lister).toHaveBeenCalledWith(2025, 12, 0, AUCUN_FILTRE, TRI_PAR_DEFAUT);
  });

  it('catalogue vide, aucun import réussi : 1 page, date non renseignée', async () => {
    const { service } = preparer(0, [], null);
    expect(await service.lister(1)).toMatchObject({
      scpis: [],
      total: 0,
      nombrePages: 1,
      misAJourLe: null,
    });
  });

  it.each(['0', '-1', '1.5', 'abc'])('page %s invalide -> 400', async (page) => {
    const { service, depot } = preparer();
    expect((await erreurDe(service.lister(page))).status).toBe(400);
    expect(depot.lister).not.toHaveBeenCalled();
  });

  it('année N-1 calculée par défaut sur la date du jour', async () => {
    const depot = {
      compter: vi.fn().mockResolvedValue(0),
      lister: vi.fn().mockResolvedValue([]),
      dateDernierImport: vi.fn().mockResolvedValue(null),
      valeursFiltres: vi.fn(),
    };
    const { anneeTaux } = await creerCatalogueService(depot).lister();
    expect(anneeTaux).toBe(new Date().getFullYear() - 1);
  });

  it('US-10 : filtres de l’URL transmis au comptage et à la liste', async () => {
    const { service, depot } = preparer(3);
    const page = await service.lister('1', {
      categorie: ['Santé', 'Bureaux'],
      pays: 'France',
      tauxMin: '4',
      tauxMax: '6',
    });
    const attendus = {
      ...AUCUN_FILTRE,
      categories: ['Santé', 'Bureaux'],
      pays: ['France'],
      taux: { min: 4, max: 6 },
    };
    expect(depot.compter).toHaveBeenCalledWith(2025, attendus);
    expect(depot.lister).toHaveBeenCalledWith(2025, 12, 0, attendus, TRI_PAR_DEFAUT);
    expect(page).toMatchObject({ total: 3, nombrePages: 1 });
  });

  it('US-11 : tri de l’URL transmis à la liste, filtres conservés', async () => {
    const { service, depot } = preparer();
    await service.lister('2', { tri: 'capitalisation-asc', pays: 'France' });
    expect(depot.lister).toHaveBeenCalledWith(
      2025,
      12,
      12,
      { ...AUCUN_FILTRE, pays: ['France'] },
      { critere: 'capitalisation', sens: 'asc' },
    );
  });

  it('US-11 : tri invalide -> 400, la base n’est pas lue', async () => {
    const { service, depot } = preparer();
    const err = await erreurDe(service.lister('1', { tri: 'prix-asc' }));
    expect(err).toMatchObject({ status: 400, message: 'Tri invalide' });
    expect(depot.lister).not.toHaveBeenCalled();
  });

  it('US-10 : filtre invalide -> 400, la base n’est pas lue', async () => {
    const { service, depot } = preparer();
    const err = await erreurDe(service.lister('1', { prixMin: 'abc' }));
    expect(err.status).toBe(400);
    expect(err.message).toBe('Filtre invalide');
    expect(depot.lister).not.toHaveBeenCalled();
  });

  it('US-10 : valeurs du panneau des filtres, tranches de capitalisation et année N-1', async () => {
    const { service, depot } = preparer();
    const options = await service.filtres();
    expect(depot.valeursFiltres).toHaveBeenCalledWith(2025);
    const { tranchesCapitalisation: _tranches, ...valeurs } = VALEURS;
    expect(options).toMatchObject({ ...valeurs, cashbacks: [0, 3], anneeTaux: 2025 });
    expect(options).not.toHaveProperty('tranchesCapitalisation');
    // AN-16 : seulement les tranches d'au moins une SCPI, dans l'ordre croissant
    expect(options.capitalisations.map((t) => t.libelle)).toEqual([
      'Moins de 100 M€',
      '100 à 500 M€',
      'Plus de 3 Md€',
    ]);
    expect(options.capitalisations[0]).toEqual({ code: 'moins-100m', libelle: 'Moins de 100 M€' });
  });

  it('AN-16 : aucune SCPI avec une capitalisation -> aucune tranche proposée', async () => {
    const { service, depot } = preparer();
    depot.valeursFiltres.mockResolvedValue({ ...VALEURS, tranchesCapitalisation: [] });
    expect((await service.filtres()).capitalisations).toEqual([]);
  });

  describe('recherche par nom', () => {
    it('texte nettoyé transmis au dépôt avec l’année N-1 et la limite de 20', async () => {
      const { service, depot } = preparer();
      expect(await service.rechercher('  pierre ')).toEqual({
        scpis: [SCPI],
        total: 1,
        anneeTaux: 2025,
      });
      expect(depot.candidatsRecherche).toHaveBeenCalledWith(2025, AUCUN_FILTRE);
      expect(depot.cartesRecherche).toHaveBeenCalledWith(2025, [1], [], 20, TRI_PAR_DEFAUT);
    });

    it('AN-14 : nombre total de SCPI trouvées, au-delà des 20 affichées', async () => {
      const { service, depot } = preparer();
      const nombreuses = Array.from({ length: 27 }, (_, i) => ({
        id: i + 1,
        nom: `SCPI ${i + 1}`,
        gerant: null,
      }));
      depot.candidatsRecherche.mockResolvedValue(nombreuses);
      const resultat = await service.rechercher('scpi', { pays: 'France' });
      expect(resultat).toMatchObject({ scpis: [SCPI], total: 27 });
      expect(depot.candidatsRecherche).toHaveBeenCalledWith(2025, {
        ...AUCUN_FILTRE,
        pays: ['France'],
      });
      expect(depot.cartesRecherche.mock.lastCall?.[1]).toHaveLength(27);
    });

    it('US-12 : filtres et tri de l’URL transmis avec le texte', async () => {
      const { service, depot } = preparer();
      await service.rechercher('pierre', { tri: 'nom-desc', pays: 'France', tauxMin: '4' });
      expect(depot.candidatsRecherche).toHaveBeenCalledWith(2025, {
        ...AUCUN_FILTRE,
        pays: ['France'],
        taux: { min: 4, max: null },
      });
      expect(depot.cartesRecherche).toHaveBeenCalledWith(2025, [1], [], 20, {
        critere: 'nom',
        sens: 'desc',
      });
    });

    it('fautes de frappe : SCPI approchantes après les exactes', async () => {
      const { service, depot } = preparer();
      // « Piere » : une lettre en moins dans « Pierre » ; « Corun » : société de gestion
      await service.rechercher('Piere');
      expect(depot.cartesRecherche).toHaveBeenLastCalledWith(2025, [], [1], 20, TRI_PAR_DEFAUT);
      await service.rechercher('Corun');
      expect(depot.cartesRecherche).toHaveBeenLastCalledWith(2025, [], [3], 20, TRI_PAR_DEFAUT);
      // « avenir rivoli » : mots dans le désordre -> exacte
      await service.rechercher('avenir rivoli');
      expect(depot.cartesRecherche).toHaveBeenLastCalledWith(2025, [2], [], 20, TRI_PAR_DEFAUT);
    });

    it('aucune SCPI trouvée : pas de cartes demandées', async () => {
      const { service, depot } = preparer();
      expect(await service.rechercher('introuvable')).toEqual({
        scpis: [],
        total: 0,
        anneeTaux: 2025,
      });
      expect(depot.cartesRecherche).not.toHaveBeenCalled();
    });

    it.each([
      [{ tri: 'prix-asc' }, 'Tri invalide'],
      [{ prixMin: 'abc' }, 'Filtre invalide'],
    ])('US-12 : %j invalide -> 400, la base n’est pas lue', async (requete, message) => {
      const { service, depot } = preparer();
      const err = await erreurDe(service.rechercher('pierre', requete));
      expect(err).toMatchObject({ status: 400, message });
      expect(depot.candidatsRecherche).not.toHaveBeenCalled();
    });

    it('texte vide ou fait d’espaces : aucune SCPI, la base n’est pas lue', async () => {
      const { service, depot } = preparer();
      expect(await service.rechercher('')).toEqual({ scpis: [], total: 0, anneeTaux: 2025 });
      expect(await service.rechercher('   ')).toEqual({ scpis: [], total: 0, anneeTaux: 2025 });
      expect(depot.candidatsRecherche).not.toHaveBeenCalled();
    });

    it('AN-12 : moins de 2 caractères (espaces retirés) : aucune SCPI, la base n’est pas lue', async () => {
      const { service, depot } = preparer();
      expect(await service.rechercher('m')).toEqual({ scpis: [], total: 0, anneeTaux: 2025 });
      expect(await service.rechercher(' m  ')).toEqual({ scpis: [], total: 0, anneeTaux: 2025 });
      expect(depot.candidatsRecherche).not.toHaveBeenCalled();
      expect(await service.rechercher('up')).toEqual({ scpis: [SCPI], total: 1, anneeTaux: 2025 });
      expect(depot.candidatsRecherche).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['absent', undefined],
      ['répété dans l’adresse', ['a', 'b']],
    ])('q %s -> 400 « Recherche invalide », la base n’est pas lue', async (_cas, q) => {
      const { service, depot } = preparer();
      const err = await erreurDe(service.rechercher(q));
      expect(err.status).toBe(400);
      expect(err.message).toBe('Recherche invalide');
      expect(depot.candidatsRecherche).not.toHaveBeenCalled();
    });
  });
});

describe('paramètres sur la ligne de log de la requête', () => {
  async function dansUneRequete(action: () => Promise<unknown>): Promise<ContexteRequete> {
    const enCours: ContexteRequete = { requestId: 'req-1' };
    await avecContexte(enCours, action).catch(() => undefined);
    return enCours;
  }

  it('liste : page, filtres actifs, tri et nombre de résultats', async () => {
    const { service } = preparer(30);
    const enCours = await dansUneRequete(() =>
      service.lister('2', { categorie: 'Santé', tauxMin: '4', tri: 'nom-asc' }),
    );
    expect(enCours.details).toEqual({
      page: 2,
      categories: 'Santé',
      taux: '≥ 4',
      tri: 'nom-asc',
      resultats: 30,
    });
  });

  it('recherche : texte, filtres, tri et nombre de résultats', async () => {
    const { service } = preparer();
    const enCours = await dansUneRequete(() => service.rechercher(' pierre ', { pays: 'France' }));
    expect(enCours.details).toEqual({
      recherche: 'pierre',
      pays: 'France',
      tri: 'taux-desc',
      resultats: 1,
      approchantes: 0,
    });
  });

  it('recherche vide : 0 résultat', async () => {
    const { service } = preparer();
    const enCours = await dansUneRequete(() => service.rechercher('  '));
    expect(enCours.details).toMatchObject({ recherche: '', resultats: 0 });
  });

  it('paramètres invalides (400) : aucun détail', async () => {
    const { service } = preparer();
    const enCours = await dansUneRequete(() => service.rechercher('pierre', { tri: 'faux' }));
    expect(enCours).not.toHaveProperty('details');
  });
});
