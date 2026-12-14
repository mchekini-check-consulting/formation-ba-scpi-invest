import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creerCatalogueService } from '../src/catalogue/service.js';
import { importScpis } from '../src/csv/import.js';
import { depotCatalogue } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';

// US-08 (SCPI-25) : liste du Catalogue lue sur un PostgreSQL 16 jetable, alimenté par
// l'import CSV (US-07a). Docker requis.
async function* lignes(...rows: Record<string, string>[]) {
  yield* rows;
}

function scpi(nom: string, taux: string, autres: Record<string, string> = {}) {
  return {
    Nom: nom,
    taux_distribution: taux,
    minimum_souscription: '1000',
    localisation: 'Allemagne,30,France,70',
    secteurs: 'Bureaux,40,Sante,60',
    prix_part: '200',
    capitalisation: '150000000',
    Gerant: `Gérant ${nom}`,
    frais_souscription: '10',
    frais_gestion: '12',
    delai_jouissance: '4',
    frequence_loyers: 'Trimestrielle',
    valeur_reconstitution: '215.5',
    iban: 'FR7630001007941234567890185',
    bic: 'BNPAFRPPXXX',
    decote_demembrement: '',
    demembrement: 'Non',
    cashback: '',
    versement_programme: 'Non',
    publicite: `Texte ${nom}`,
    ...autres,
  };
}

describe('Catalogue (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let service: ReturnType<typeof creerCatalogueService>;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    const db = createDb(pool);
    service = creerCatalogueService(depotCatalogue(db));
  });

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  it('catalogue vide : aucune SCPI, date de mise à jour non renseignée', async () => {
    expect(await service.lister()).toMatchObject({
      scpis: [],
      total: 0,
      nombrePages: 1,
      misAJourLe: null,
    });
  });

  it('scénarios 1 à 4 : tri par taux N-1, 12 par page, N/C en fin de liste', async () => {
    const db = createDb(pool);
    // 13 SCPI avec un taux (de 1 % à 13 %) + 1 SCPI récente sans taux (seule donnée
    // facultative à l'import, US-07c)
    const avecTaux = Array.from({ length: 13 }, (_, i) => scpi(`SCPI ${i + 1}`, `${i + 1},0.5`));
    await importScpis(db, lignes(scpi('Nouvelle', ''), ...avecTaux));
    // Société de gestion, capitalisation, secteurs et pays absents en base (données
    // antérieures aux contrôles de l'import) : affichés N/C, jamais 0
    await pool.query(
      `update scpi_catalog set gerant = ' ', capitalisation = null where nom = 'Nouvelle'`,
    );
    for (const table of ['scpi_secteurs', 'scpi_localisation']) {
      await pool.query(
        `delete from ${table} where scpi_id = (select id from scpi_catalog where nom = 'Nouvelle')`,
      );
    }
    const fin = new Date('2026-11-05T02:00:00Z');
    await pool.query(
      `insert into import_rapport (statut, fin) values ('reussi', $1), ('echec', now())`,
      [fin],
    );

    const page1 = await service.lister();
    expect(page1).toMatchObject({ total: 14, nombrePages: 2, misAJourLe: fin });
    expect(page1.scpis).toHaveLength(12);
    expect(page1.scpis.map((s) => s.tauxDistribution)).toEqual([
      13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    expect(page1.scpis[0]).toEqual({
      id: expect.any(Number),
      nom: 'SCPI 13',
      gerant: 'Gérant SCPI 13',
      tauxDistribution: 13,
      capitalisation: 150000000,
      categorie: 'Santé',
      zoneGeographique: 'France',
      minimumSouscription: 1000,
      cashback: null,
    });

    const page2 = await service.lister('2');
    expect(page2.scpis.map((s) => s.nom)).toEqual(['SCPI 1', 'Nouvelle']);
    // Données manquantes : null (affichées N/C), jamais 0
    expect(page2.scpis[1]).toMatchObject({
      tauxDistribution: null,
      capitalisation: null,
      gerant: null,
      categorie: null,
      zoneGeographique: null,
    });
  });

  it('SCPI-252 : minimum à investir et cashback sur la carte, absents -> null (jamais 0)', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Corum Origin', '6,5', { minimum_souscription: '1090', cashback: '5' }),
        scpi('Iroko Zen', '5,4', { cashback: '0' }),
        scpi('Sofidynamic', '4,3'),
      ),
    );
    // Minimum absent en base (données antérieures aux contrôles de l'import)
    await pool.query(
      `update scpi_catalog set minimum_souscription = null where nom = 'Sofidynamic'`,
    );

    const { scpis } = await service.lister();
    expect(
      scpis.map(({ nom, minimumSouscription, cashback }) => ({
        nom,
        minimumSouscription,
        cashback,
      })),
    ).toEqual([
      { nom: 'Corum Origin', minimumSouscription: 1090, cashback: 5 },
      { nom: 'Iroko Zen', minimumSouscription: 1000, cashback: 0 },
      { nom: 'Sofidynamic', minimumSouscription: null, cashback: null },
    ]);
  });

  it('SCPI-252 : filtre du cashback, aucun cashback = 0 % ou non renseigné', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Transitions Europe', '7,6', { cashback: '5' }),
        scpi('Comète', '6,5', { cashback: '4' }),
        scpi('Osmo Energie', '5,4', { cashback: '2' }),
        scpi('Iroko Zen', '4,3', { cashback: '0' }),
        scpi('Sofidynamic', '3,2'),
      ),
    );
    const noms = async (requete: Record<string, string | string[]>) =>
      (await service.lister(undefined, requete)).scpis.map((s) => s.nom);

    // Un seul choix : exactement ce cashback ; plusieurs : au moins un (OU)
    expect(await noms({ cashback: '5' })).toEqual(['Transitions Europe']);
    expect(await noms({ cashback: ['2', '4'] })).toEqual(['Comète', 'Osmo Energie']);
    expect(await noms({ cashback: '3' })).toEqual([]);
    // Aucun cashback : 0 % ou non renseigné
    expect(await noms({ cashback: '0' })).toEqual(['Iroko Zen', 'Sofidynamic']);
    expect(await noms({ cashback: ['0', '5'] })).toEqual([
      'Transitions Europe',
      'Iroko Zen',
      'Sofidynamic',
    ]);
    // Tous les cashbacks (1 à 5 %) : SCPI sans cashback exclues
    expect(await noms({ cashback: ['1', '2', '3', '4', '5'] })).toEqual([
      'Transitions Europe',
      'Comète',
      'Osmo Energie',
    ]);
    // AN-16 : seuls les cashbacks d'au moins une SCPI sont proposés (0 = aucun cashback)
    expect((await service.filtres()).cashbacks).toEqual([0, 2, 4, 5]);
  });

  it('US-10 : filtres combinés, valeurs du panneau, donnée manquante jamais égale à 0', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Alpha', '5,4', {
          secteurs: 'Bureaux,80,Sante,20',
          localisation: 'France,100',
          capitalisation: '50000000',
          prix_part: '180,190',
          Gerant: 'Gestion A',
        }),
        scpi('Beta', '6,5', {
          secteurs: 'Commerces,100',
          localisation: 'Espagne,100',
          capitalisation: '4000000000',
          frais_souscription: '0',
          minimum_souscription: '5000',
          Gerant: 'Gestion B',
          frais_gestion: '8',
          delai_jouissance: '0',
          frequence_loyers: 'Mensuelle',
          demembrement: 'Oui',
          decote_demembrement: '5,80,10,70',
        }),
        scpi('Gamma', '', {
          secteurs: 'Sante,100',
          localisation: 'France,50,Espagne,50',
          capitalisation: '700000000',
          Gerant: 'Gestion A',
          frais_gestion: '15',
          delai_jouissance: '6',
          versement_programme: 'Oui',
        }),
      ),
    );
    const noms = async (requete: Record<string, unknown>) =>
      (await service.lister('1', requete)).scpis.map((s) => s.nom);

    // Nouveaux filtres : frais de gestion, délai de jouissance, fréquence, options
    expect(await noms({ fraisGestionMax: '12' })).toEqual(['Beta', 'Alpha']);
    expect(await noms({ fraisGestionMin: '13' })).toEqual(['Gamma']);
    expect(await noms({ jouissanceMin: '4', jouissanceMax: '6' })).toEqual(['Alpha', 'Gamma']);
    expect(await noms({ frequence: 'Mensuelle' })).toEqual(['Beta']);
    expect(await noms({ frequence: ['Mensuelle', 'Trimestrielle'] })).toEqual([
      'Beta',
      'Alpha',
      'Gamma',
    ]);
    expect(await noms({ demembrement: 'oui' })).toEqual(['Beta']);
    expect(await noms({ versementProgramme: 'oui' })).toEqual(['Gamma']);
    expect(await noms({ demembrement: 'oui', versementProgramme: 'oui' })).toEqual([]);

    // Secteur présent, même minoritaire (Alpha : 20 % Santé)
    expect(await noms({ categorie: 'Santé' })).toEqual(['Alpha', 'Gamma']);
    // Plusieurs valeurs d'un même filtre : OU
    expect(await noms({ categorie: ['Santé', 'Commerces'] })).toEqual(['Beta', 'Alpha', 'Gamma']);
    // Plusieurs filtres : ET ; pays présent, même à 50 %
    expect(await noms({ categorie: 'Santé', pays: 'Espagne' })).toEqual(['Gamma']);
    // Mode « tous » : toutes les valeurs présentes (Alpha : Bureaux 80 % et Santé 20 %)
    expect(await noms({ categorie: ['Santé', 'Bureaux'], categorieMode: 'tous' })).toEqual([
      'Alpha',
    ]);
    expect(await noms({ pays: ['France', 'Espagne'], paysMode: 'tous' })).toEqual(['Gamma']);
    // Mode « uniquement » : secteurs (pays) de 25 % ou moins ignorés ; Alpha reste une SCPI
    // de Bureaux malgré ses 20 % de Santé, Gamma (50 % Espagne) n'est pas « que France »
    expect(await noms({ categorie: 'Bureaux', categorieMode: 'uniquement' })).toEqual(['Alpha']);
    expect(await noms({ categorie: 'Santé', categorieMode: 'uniquement' })).toEqual(['Gamma']);
    expect(await noms({ categorie: ['Santé', 'Commerces'], categorieMode: 'uniquement' })).toEqual([
      'Beta',
      'Gamma',
    ]);
    expect(await noms({ pays: 'France', paysMode: 'uniquement' })).toEqual(['Alpha']);
    expect(await noms({ pays: ['France', 'Espagne'], paysMode: 'uniquement' })).toEqual([
      'Beta',
      'Alpha',
      'Gamma',
    ]);
    expect(await noms({ gerant: 'Gestion A' })).toEqual(['Alpha', 'Gamma']);
    expect(await noms({ capitalisation: ['moins-100m', 'plus-3md'] })).toEqual(['Beta', 'Alpha']);
    // Bornes incluses ; Gamma sans taux N-1 exclue d'un filtre sur le taux
    expect(await noms({ tauxMin: '4', tauxMax: '6' })).toEqual(['Beta', 'Alpha']);
    expect(await noms({ tauxMax: '5' })).toEqual(['Alpha']);
    // Prix de la part le plus récent : première valeur du CSV (Alpha : 180 €)
    expect(await noms({ prixMax: '179' })).toEqual([]);
    expect(await noms({ prixMin: '180', prixMax: '180' })).toEqual(['Alpha']);
    expect(await noms({ fraisMax: '0' })).toEqual(['Beta']);
    expect(await noms({ minimumMin: '2000' })).toEqual(['Beta']);
    expect(await service.lister('1', { categorie: 'Logistique' })).toMatchObject({
      scpis: [],
      total: 0,
    });
    expect((await service.lister('1', { categorie: 'Santé' })).total).toBe(2);

    expect(await service.filtres()).toEqual({
      categories: ['Bureaux', 'Commerces', 'Santé'],
      pays: ['Espagne', 'France'],
      gerants: ['Gestion A', 'Gestion B'],
      taux: { min: 5, max: 6 },
      prix: { min: 180, max: 200 },
      frais: { min: 0, max: 10 },
      minimum: { min: 1000, max: 5000 },
      fraisGestion: { min: 8, max: 15 },
      jouissance: { min: 0, max: 6 },
      frequences: ['Mensuelle', 'Trimestrielle'],
      cashbacks: [0],
      // AN-16 : seulement les tranches d'au moins une SCPI (aucune entre 100 et 500 M€
      // ni entre 1 et 3 Md€)
      capitalisations: [
        { code: 'moins-100m', libelle: 'Moins de 100 M€' },
        { code: '500m-1md', libelle: '500 M€ à 1 Md€' },
        { code: 'plus-3md', libelle: 'Plus de 3 Md€' },
      ],
      anneeTaux: new Date().getFullYear() - 1,
    });
  });

  it('US-11 : tri dans les deux sens, égalité alphabétique, valeur manquante en fin', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    // Alpha et Delta : mêmes valeurs partout (égalité) ; Gamma : aucune valeur renseignée
    const commun = { localisation: 'France,100', secteurs: 'Bureaux,100' };
    await importScpis(
      db,
      lignes(
        scpi('Delta', '5', { ...commun, capitalisation: '300000000', Gerant: 'Zeta Gestion' }),
        scpi('Gamma', ''),
        scpi('Alpha', '5', { ...commun, capitalisation: '300000000', Gerant: 'Zeta Gestion' }),
        scpi('Beta', '7', {
          localisation: 'Espagne,100',
          secteurs: 'Commerces,100',
          capitalisation: '100000000',
          Gerant: 'Abc Gestion',
        }),
      ),
    );
    await pool.query(
      `update scpi_catalog set gerant = ' ', capitalisation = null where nom = 'Gamma'`,
    );
    for (const table of ['scpi_secteurs', 'scpi_localisation']) {
      await pool.query(
        `delete from ${table} where scpi_id = (select id from scpi_catalog where nom = 'Gamma')`,
      );
    }
    const noms = async (requete: Record<string, unknown>) =>
      (await service.lister('1', requete)).scpis.map((s) => s.nom);

    // Scénario 1 : par défaut, taux N-1 décroissant
    expect(await noms({})).toEqual(['Beta', 'Alpha', 'Delta', 'Gamma']);
    // Scénarios 2, 3, 5 et 6 : les deux sens, égalité -> A à Z, manquant toujours en fin
    const attendus: Record<string, string[]> = {
      'taux-asc': ['Alpha', 'Delta', 'Beta', 'Gamma'],
      'taux-desc': ['Beta', 'Alpha', 'Delta', 'Gamma'],
      'capitalisation-asc': ['Beta', 'Alpha', 'Delta', 'Gamma'],
      'capitalisation-desc': ['Alpha', 'Delta', 'Beta', 'Gamma'],
      'pays-asc': ['Beta', 'Alpha', 'Delta', 'Gamma'],
      'pays-desc': ['Alpha', 'Delta', 'Beta', 'Gamma'],
      'secteur-asc': ['Alpha', 'Delta', 'Beta', 'Gamma'],
      'secteur-desc': ['Beta', 'Alpha', 'Delta', 'Gamma'],
      'gerant-asc': ['Beta', 'Alpha', 'Delta', 'Gamma'],
      'gerant-desc': ['Alpha', 'Delta', 'Beta', 'Gamma'],
      // Scénario 4 : par nom
      'nom-asc': ['Alpha', 'Beta', 'Delta', 'Gamma'],
      'nom-desc': ['Gamma', 'Delta', 'Beta', 'Alpha'],
    };
    for (const [tri, ordre] of Object.entries(attendus)) {
      expect({ tri, ordre: await noms({ tri }) }).toEqual({ tri, ordre });
    }
    // Filtres actifs conservés
    expect(await noms({ tri: 'capitalisation-desc', pays: 'France' })).toEqual(['Alpha', 'Delta']);
  });

  it('AN-13 : tri par nom et par gérant sans tenir compte des majuscules ni des accents', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('NCap Education Sante', '5', { Gerant: 'Zeta' }),
        scpi('Ncap Continent', '5', { Gerant: 'zeta' }),
        scpi('Épargne Pierre', '5', { Gerant: 'Édissimmo' }),
        scpi('Elysées Pierre', '5', { Gerant: 'Atlas' }),
        scpi('Activimmo', '5', { Gerant: 'Eden' }),
      ),
    );
    const noms = async (tri: string) =>
      (await service.lister('1', { tri })).scpis.map((s) => s.nom);

    expect(await noms('nom-asc')).toEqual([
      'Activimmo',
      'Elysées Pierre',
      'Épargne Pierre',
      'Ncap Continent',
      'NCap Education Sante',
    ]);
    expect(await noms('nom-desc')).toEqual([
      'NCap Education Sante',
      'Ncap Continent',
      'Épargne Pierre',
      'Elysées Pierre',
      'Activimmo',
    ]);
    // Gérants « Zeta » et « zeta » à égalité -> ordre alphabétique du nom
    expect(await noms('gerant-asc')).toEqual([
      'Elysées Pierre',
      'Activimmo',
      'Épargne Pierre',
      'Ncap Continent',
      'NCap Education Sante',
    ]);
    expect(await noms('gerant-desc')).toEqual([
      'Ncap Continent',
      'NCap Education Sante',
      'Épargne Pierre',
      'Activimmo',
      'Elysées Pierre',
    ]);
  });

  it('recherche : nom qui contient le texte, majuscules ignorées, % et _ cherchés tels quels', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Pierre Plus', '4'),
        scpi('Rivoli Pierre', '6'),
        scpi('Epargne 100%', '5'),
        scpi('Autre', '5'),
      ),
    );
    const noms = async (q: string) => (await service.rechercher(q)).scpis.map((s) => s.nom);

    // Même tri que le Catalogue : taux N-1 décroissant
    expect(await noms('PIERRE')).toEqual(['Rivoli Pierre', 'Pierre Plus']);
    // Même carte que le Catalogue, avec l'année du taux
    expect(await service.rechercher('rivoli')).toEqual({
      scpis: [
        {
          id: expect.any(Number),
          nom: 'Rivoli Pierre',
          gerant: 'Gérant Rivoli Pierre',
          tauxDistribution: 6,
          capitalisation: 150000000,
          categorie: 'Santé',
          zoneGeographique: 'France',
          minimumSouscription: 1000,
          cashback: null,
        },
      ],
      total: 1,
      anneeTaux: new Date().getFullYear() - 1,
    });
    expect(await noms('100%')).toEqual(['Epargne 100%']);
    expect(await noms('0%')).toEqual(['Epargne 100%']);
    expect(await noms('e_')).toEqual([]);
    expect(await noms('introuvable')).toEqual([]);
    // AN-12 : moins de 2 caractères -> aucune SCPI
    expect(await noms('%')).toEqual([]);
    expect(await noms('p')).toEqual([]);
  });

  it('AN-12 : recherche sur le nom et la société de gestion, accents et majuscules ignorés', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Upéka', '6', { Gerant: 'Corum' }),
        scpi('Transitions Europe', '5', { Gerant: 'Arkéa REIM' }),
        scpi('Cœur de Ville', '4', { Gerant: 'Sofidy' }),
        scpi('Autre', '3', { Gerant: 'Atlas' }),
      ),
    );
    const noms = async (q: string) => (await service.rechercher(q)).scpis.map((s) => s.nom);

    expect(await noms('upeka')).toEqual(['Upéka']);
    expect(await noms('UPÉKA')).toEqual(['Upéka']);
    expect(await noms('arkea')).toEqual(['Transitions Europe']);
    expect(await noms('ARKÉA reim')).toEqual(['Transitions Europe']);
    // Exacte d'abord, puis approchantes à 2 fautes (choix BA : 2 fautes dès 5 lettres) :
    // gérant « Corum », et « eur » au début de « Europe »
    expect(await noms('coeur')).toEqual(['Cœur de Ville', 'Upéka', 'Transitions Europe']);
    expect(await noms('sofidy')).toEqual(['Cœur de Ville']);
    expect(await noms('introuvable')).toEqual([]);
  });

  it('tolérance aux erreurs de saisie : fautes, mots dans le désordre, espaces et tirets', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Corum Origin', '6', { Gerant: 'Corum' }),
        scpi('Iroko Zen', '7', { Gerant: 'Iroko' }),
        scpi('Pierre-Papier', '5', { Gerant: 'Atlas' }),
        scpi('Coruna', '8', { Gerant: 'Atlas' }),
        scpi('Corum XL', '4', { Gerant: 'Corum' }),
      ),
    );
    const recherche = (q: string) => service.rechercher(q);
    const noms = async (q: string) => (await recherche(q)).scpis.map((s) => s.nom);

    // Fautes de frappe : 1 faute (3-4 lettres), 2 fautes (5 lettres et plus)
    expect(await noms('Iroko Zne')).toEqual(['Iroko Zen']);
    expect(await noms('Coprum Origin')).toEqual(['Corum Origin']);
    // Exactes d'abord (taux décroissant), puis approchantes (taux décroissant)
    expect(await noms('Corun')).toEqual(['Coruna', 'Corum Origin', 'Corum XL']);
    expect((await recherche('Corun')).total).toBe(3);
    // Mots dans le désordre, espaces, tirets et apostrophes ignorés
    expect(await noms('zen iroko')).toEqual(['Iroko Zen']);
    expect(await noms('IrokoZen')).toEqual(['Iroko Zen']);
    expect(await noms('pierre papier')).toEqual(['Pierre-Papier']);
    // Mot court : aucune faute tolérée
    expect(await noms('xm')).toEqual([]);
    // Combinée aux filtres
    expect(
      (await service.rechercher('Corun', { gerant: 'Corum' })).scpis.map((s) => s.nom),
    ).toEqual(['Corum Origin', 'Corum XL']);
  });

  it('recherche : 20 SCPI au plus ; à taux égal, triées par nom', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    const nombreuses = Array.from({ length: 25 }, (_, i) =>
      scpi(`SCPI ${String(i + 1).padStart(2, '0')}`, '5'),
    );
    await importScpis(db, lignes(...nombreuses));
    const resultat = await service.rechercher('scpi');
    const trouvees = resultat.scpis;
    expect(trouvees).toHaveLength(20);
    // AN-14 : nombre total de SCPI trouvées, au-delà des 20 affichées
    expect(resultat.total).toBe(25);
    expect((await service.rechercher('scpi 1')).total).toBe(10);
    expect(trouvees[0].nom).toBe('SCPI 01');
    expect(trouvees[19].nom).toBe('SCPI 20');
    // US-12 : la limite de 20 s'applique après le tri choisi
    const parNomDecroissant = (await service.rechercher('scpi', { tri: 'nom-desc' })).scpis;
    expect(parNomDecroissant[0].nom).toBe('SCPI 25');
    expect(parNomDecroissant[19].nom).toBe('SCPI 06');
  });

  it('US-12 : recherche combinée aux filtres et au tri', async () => {
    const db = createDb(pool);
    await pool.query('delete from scpi_catalog');
    await importScpis(
      db,
      lignes(
        scpi('Pierre Alpha', '6', { localisation: 'France,100', capitalisation: '300000000' }),
        scpi('Pierre Beta', '4', { localisation: 'France,100', capitalisation: '100000000' }),
        scpi('Pierre Gamma', '8', { localisation: 'Espagne,100', capitalisation: '50000000' }),
        scpi('Pierre Delta', '', { localisation: 'France,100', capitalisation: '200000000' }),
        scpi('Rivoli', '9', { localisation: 'France,100' }),
      ),
    );
    const noms = async (requete: Record<string, unknown>) =>
      (await service.rechercher('pierre', requete)).scpis.map((s) => s.nom);

    // Scénario 1 : recherche + filtres + tri ; Gamma (Espagne) et Rivoli (nom) exclues
    expect(await noms({ pays: 'France', tri: 'capitalisation-asc' })).toEqual([
      'Pierre Beta',
      'Pierre Delta',
      'Pierre Alpha',
    ]);
    // Scénario 4 : changer de tri réordonne seulement les résultats filtrés ; valeur
    // manquante (Delta sans taux) en fin dans les deux sens
    expect(await noms({ pays: 'France', tri: 'taux-asc' })).toEqual([
      'Pierre Beta',
      'Pierre Alpha',
      'Pierre Delta',
    ]);
    expect(await noms({ pays: 'France', tri: 'taux-desc' })).toEqual([
      'Pierre Alpha',
      'Pierre Beta',
      'Pierre Delta',
    ]);
    // Scénario 2 : sans tri choisi, taux N-1 décroissant ; un filtre restreint la recherche
    expect(await noms({})).toEqual(['Pierre Gamma', 'Pierre Alpha', 'Pierre Beta', 'Pierre Delta']);
    expect(await noms({ tauxMin: '5' })).toEqual(['Pierre Gamma', 'Pierre Alpha']);
  });
});
