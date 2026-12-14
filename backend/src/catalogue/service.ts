import { HttpError } from '../logging/http-error.js';
import { detaillerAction } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { borner, detailsCatalogue } from './details-log.js';
import {
  type FiltresCatalogue,
  type Plage,
  TRANCHES_CAPITALISATION,
  lireFiltres,
} from './filtres.js';
import { RECHERCHE_MIN } from './normalisation.js';
import { type Candidat, classer } from './recherche-approchee.js';
import { type TriCatalogue, lireTri } from './tri.js';

// US-08 : liste des SCPI du Catalogue. Une donnée non renseignée reste null (affichée
// « N/C » par l'écran), jamais remplacée par 0.
export type ScpiCatalogue = {
  id: number;
  nom: string;
  gerant: string | null;
  // taux de distribution de l'année N-1, en %
  tauxDistribution: number | null;
  // en euros
  capitalisation: number | null;
  // secteur majoritaire (plus fort pourcentage)
  categorie: string | null;
  // pays majoritaire (plus fort pourcentage)
  zoneGeographique: string | null;
  // SCPI-252 (US-01) : investissement minimum, en euros
  minimumSouscription: number | null;
  // SCPI-252 (US-01) : cashback à la souscription, en %
  cashback: number | null;
};

export type PageCatalogue = {
  scpis: ScpiCatalogue[];
  total: number;
  page: number;
  taillePage: number;
  nombrePages: number;
  anneeTaux: number;
  // fin du dernier import réussi (US-07a), null si aucun import n'a encore réussi
  misAJourLe: Date | null;
};

// Valeurs proposées dans le panneau des filtres (US-10a, US-10b), issues du référentiel
export type ValeursFiltres = {
  categories: string[];
  pays: string[];
  gerants: string[];
  // bornes des curseurs : plus petite et plus grande valeur renseignée (null si aucune)
  taux: Plage;
  prix: Plage;
  frais: Plage;
  minimum: Plage;
  fraisGestion: Plage;
  jouissance: Plage;
  // fréquences de versement présentes dans les données
  frequences: string[];
  // AN-16 : cashbacks (en %) d'au moins une SCPI, croissants ; 0 = aucun cashback
  cashbacks: number[];
  // AN-16 : codes des tranches de capitalisation d'au moins une SCPI (non renvoyé à
  // l'écran : sert à ne proposer que ces tranches)
  tranchesCapitalisation: string[];
};

export type OptionsFiltres = Omit<ValeursFiltres, 'tranchesCapitalisation'> & {
  capitalisations: { code: string; libelle: string }[];
  anneeTaux: number;
};

export type DepotCatalogue = {
  // SCPI qui satisfont les filtres (toutes sans filtre)
  compter(anneeTaux: number, filtres: FiltresCatalogue): Promise<number>;
  // Tri choisi (US-11, tri.ts) ; égalité -> ordre alphabétique, valeur manquante -> fin
  // de liste
  lister(
    anneeTaux: number,
    limite: number,
    decalage: number,
    filtres: FiltresCatalogue,
    tri: TriCatalogue,
  ): Promise<ScpiCatalogue[]>;
  valeursFiltres(anneeTaux: number): Promise<ValeursFiltres>;
  dateDernierImport(): Promise<Date | null>;
  // Recherche (US-12) : nom et société de gestion des SCPI qui satisfont les filtres, pour
  // les comparer au texte tapé (recherche-approchee.ts)
  candidatsRecherche(anneeTaux: number, filtres: FiltresCatalogue): Promise<Candidat[]>;
  // Cartes des SCPI trouvées (limite au plus) : exactes d'abord, puis approchantes, chaque
  // groupe dans l'ordre du tri choisi ; même carte que le Catalogue
  cartesRecherche(
    anneeTaux: number,
    exacts: number[],
    approchants: number[],
    limite: number,
    tri: TriCatalogue,
  ): Promise<ScpiCatalogue[]>;
};

// Résultat de la recherche par nom : SCPI trouvées (LIMITE_RECHERCHE au plus), leur
// nombre total (AN-14) et l'année de leur taux affiché
export type ResultatRecherche = {
  scpis: ScpiCatalogue[];
  total: number;
  anneeTaux: number;
};

// Nombre maximum de SCPI renvoyées par la recherche
export const LIMITE_RECHERCHE = 20;

export const TAILLE_PAGE = 12;

// Couche service du Catalogue (US-08)
export function creerCatalogueService(depot: DepotCatalogue, maintenant = () => new Date()) {
  // Taux N-1 : l'import range le premier taux du CSV sous l'année précédente
  const anneeN1 = () => maintenant().getFullYear() - 1;

  async function lister(
    pageDemandee: unknown = 1,
    requete: Record<string, unknown> = {},
  ): Promise<PageCatalogue> {
    const page = pageDemandee === undefined || pageDemandee === '' ? 1 : Number(pageDemandee);
    if (!Number.isInteger(page) || page < 1) {
      throw new HttpError(400, 'Numéro de page invalide');
    }
    const filtres = lireFiltres(requete);
    const tri = lireTri(requete.tri);
    detaillerAction({ page, ...detailsCatalogue(filtres, tri) });
    const anneeTaux = anneeN1();
    const [total, scpis, misAJourLe] = await Promise.all([
      depot.compter(anneeTaux, filtres),
      depot.lister(anneeTaux, TAILLE_PAGE, (page - 1) * TAILLE_PAGE, filtres, tri),
      depot.dateDernierImport(),
    ]);
    detaillerAction({ resultats: total });
    return {
      scpis,
      total,
      page,
      taillePage: TAILLE_PAGE,
      nombrePages: Math.max(1, Math.ceil(total / TAILLE_PAGE)),
      anneeTaux,
      misAJourLe,
    };
  }

  async function filtres(): Promise<OptionsFiltres> {
    const anneeTaux = anneeN1();
    const { tranchesCapitalisation, ...valeurs } = await depot.valeursFiltres(anneeTaux);
    return {
      ...valeurs,
      // AN-16 : seulement les tranches d'au moins une SCPI
      capitalisations: TRANCHES_CAPITALISATION.filter((t) =>
        tranchesCapitalisation.includes(t.code),
      ).map(({ code, libelle }) => ({ code, libelle })),
      anneeTaux,
    };
  }

  // Recherche d'une SCPI par son nom, combinée aux filtres et au tri du Catalogue (US-12)
  // 400 si q n'est pas un texte (absent ou répété dans l'adresse), si un filtre ou le tri
  // est invalide ; aucune SCPI si le texte fait moins de RECHERCHE_MIN caractères (AN-12,
  // même seuil que l'écran)
  async function rechercher(
    q: unknown,
    requete: Record<string, unknown> = {},
  ): Promise<ResultatRecherche> {
    if (typeof q !== 'string') {
      throw new HttpError(400, 'Recherche invalide');
    }
    const filtres = lireFiltres(requete);
    const tri = lireTri(requete.tri);
    const texte = q.trim();
    detaillerAction({ recherche: borner(texte), ...detailsCatalogue(filtres, tri) });
    const anneeTaux = anneeN1();
    if (texte.length < RECHERCHE_MIN) {
      detaillerAction({ resultats: 0 });
      return { scpis: [], total: 0, anneeTaux };
    }
    // Tolérance aux erreurs de saisie : exactes, puis approchantes (recherche-approchee.ts)
    const { exacts, approchants } = classer(
      texte,
      await depot.candidatsRecherche(anneeTaux, filtres),
    );
    // AN-14 : nombre total de SCPI trouvées, au-delà des LIMITE_RECHERCHE affichées
    const total = exacts.length + approchants.length;
    const scpis =
      total === 0
        ? []
        : await depot.cartesRecherche(anneeTaux, exacts, approchants, LIMITE_RECHERCHE, tri);
    detaillerAction({ resultats: total, approchantes: approchants.length });
    return { scpis, total, anneeTaux };
  }

  return loggable('CatalogueService', { lister, filtres, rechercher });
}

export type CatalogueService = ReturnType<typeof creerCatalogueService>;
