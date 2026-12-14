import { randomBytes } from 'node:crypto';
import { type SQL, and, asc, desc, eq, gte, isNull, lte, max, or, sql } from 'drizzle-orm';
import type { Db } from './index.js';
import {
  type FiltresCatalogue,
  type Mode,
  type Plage,
  SEUIL_PRINCIPAL,
  TRANCHES_CAPITALISATION,
} from '../catalogue/filtres.js';
import { LETTRES_ACCENTUEES, LETTRES_SANS_ACCENT, LIGATURES } from '../catalogue/normalisation.js';
import type { Candidat } from '../catalogue/recherche-approchee.js';
import type { DepotCatalogue, ScpiCatalogue, ValeursFiltres } from '../catalogue/service.js';
import { type CritereTri, TRI_PAR_DEFAUT, type TriCatalogue } from '../catalogue/tri.js';
import {
  DUREE_EVOLUTION,
  type DepotComparaison,
  type LigneComparable,
} from '../comparaison/service.js';
import type { DepotTentativesConnexion } from '../comptes/service.js';
import type { ConditionsScpi, DepotDemandes } from '../demandes/service.js';
import type { DepotFiche, LigneFiche } from '../fiche/service.js';
import { BAREME_2026 } from '../fiscalite/bareme.js';
import type { Parametres } from '../fiscalite/calcul.js';
import type { DepotEstimation } from '../fiscalite/estimation.js';
import type { DepotFiscalite, SituationFamiliale } from '../fiscalite/service.js';
import { ETAPE_RECAPITULATIF } from '../kyc/champs.js';
import type { DepotPieces, PieceKyc } from '../kyc/pieces-service.js';
import type { DepotKyc, EtatKyc } from '../kyc/service.js';
import type { DepotInformations, Justificatif, LigneHistorique } from '../informations/service.js';
import type { DepotProfils, DepotQuestionnaires } from '../investisseur/service.js';
import type { DepotSimulation, LigneSimulable } from '../simulation/service.js';
import type { DepotMesSimulations, SimulationEnregistree } from '../mes-simulations/service.js';
import type { DepotOutilsImport } from '../outils/service.js';
import type { DepotPortefeuille, LigneInvestissement } from '../portefeuille/service.js';
import type { DepotVersementsPortefeuille, LigneVersement } from '../portefeuille/versements.js';
import type { DossierATransmettre } from '../transmission/message.js';
import type { DepotAccuseReception } from '../reception/accuse-service.js';
import type { Decision, DepotDecision } from '../reception/decision-service.js';
import type { DepotPaiement } from '../reception/paiement-service.js';
import type { DepotPrelevement } from '../reception/prelevement-service.js';
import type { DepotDistribution } from '../reception/distribution-service.js';
import type { DepotRevenusRecus, LigneRevenu } from '../portefeuille/revenus-recus.js';
import type { DepotDonneesTest } from '../outils/donnees-test-service.js';
import type { DepotTransmission } from '../transmission/service.js';
import type { VersementATransmettre } from '../versements/message.js';
import type { DepotVersements, ScpiVersement } from '../versements/service.js';
import { echeanceSuivante } from '../versements/regles.js';
import type { DepotTransmissionVersements } from '../versements/transmission.js';
import {
  acceptationCgu,
  authUser,
  dossierInvestissement,
  historiqueInformation,
  informationFiscale,
  justificatif,
  kyc,
  kycPiece,
  messageRecu,
  parametre,
  profilInvestisseur,
  questionnaireInvestisseur,
  simulationEnregistree,
  tentativeConnexion,
  TABLE_IMPORT_RAPPORT,
  TABLE_SCPI_CATALOG,
  TABLE_SCPI_SUPPRIMEE,
  revenuRecu,
  versementProgramme,
} from './schema.js';

// Accès aux données (testé par test/*.e2e-test.ts sur une vraie base)

// Clé de signature des sessions Better-Auth : BETTER_AUTH_SECRET si la plateforme la
// fournit, sinon générée au premier démarrage et gardée en base (identique pour tous
// les réplicas, aucune valeur secrète dans le dépôt ni dans helm.yaml).
export async function secretDesSessions(
  db: Db,
  depuisEnvironnement = process.env.BETTER_AUTH_SECRET,
): Promise<string> {
  if (depuisEnvironnement) {
    return depuisEnvironnement;
  }
  const cle = 'better_auth_secret';
  await db
    .insert(parametre)
    .values({ cle, valeur: randomBytes(32).toString('base64url') })
    .onConflictDoNothing();
  const [ligne] = await db.select().from(parametre).where(eq(parametre.cle, cle));
  return ligne.valeur;
}

// US-05a : une ligne par utilisateur, créée à la première étape puis mise à jour
export function depotQuestionnaires(db: Db): DepotQuestionnaires {
  return {
    async lire(utilisateurId) {
      const [ligne] = await db
        .select({
          etapeCourante: questionnaireInvestisseur.etapeCourante,
          reponses: questionnaireInvestisseur.reponses,
        })
        .from(questionnaireInvestisseur)
        .where(eq(questionnaireInvestisseur.utilisateurId, utilisateurId));
      return ligne ?? null;
    },
    async enregistrer(utilisateurId, { etapeCourante, reponses }, versionQuestionnaire) {
      await db
        .insert(questionnaireInvestisseur)
        .values({ utilisateurId, etapeCourante, reponses, versionQuestionnaire })
        .onConflictDoUpdate({
          target: questionnaireInvestisseur.utilisateurId,
          set: { etapeCourante, reponses, versionQuestionnaire, misAJourLe: new Date() },
        });
    },
  };
}

// US-05b : profils validés, jamais modifiés (une mise à jour ajoute une ligne, US-05d)
export function depotProfils(db: Db): DepotProfils {
  return {
    async existe(utilisateurId) {
      const lignes = await db
        .select({ id: profilInvestisseur.id })
        .from(profilInvestisseur)
        .where(eq(profilInvestisseur.utilisateurId, utilisateurId))
        .limit(1);
      return lignes.length > 0;
    },
    async derniereValidation(utilisateurId) {
      const [ligne] = await db
        .select({
          valideLe: profilInvestisseur.valideLe,
          versionQuestionnaire: profilInvestisseur.versionQuestionnaire,
        })
        .from(profilInvestisseur)
        .where(eq(profilInvestisseur.utilisateurId, utilisateurId))
        .orderBy(desc(profilInvestisseur.valideLe), desc(profilInvestisseur.id))
        .limit(1);
      return ligne ?? null;
    },
    async enregistrer(utilisateurId, p) {
      await db.insert(profilInvestisseur).values({
        utilisateurId,
        profil: p.profil,
        score: p.score,
        reponses: p.reponses,
        avertissements: p.avertissements,
        versionQuestionnaire: p.versionQuestionnaire,
      });
    },
  };
}

export function depotAcceptationsCgu(db: Db) {
  return {
    async enregistrer(utilisateurId: string, versionCgu: string, accepteeLe: Date): Promise<void> {
      await db.insert(acceptationCgu).values({ utilisateurId, versionCgu, accepteeLe });
    },
  };
}

// US-03b : échecs de connexion par empreinte d'email
export function depotTentativesConnexion(db: Db): DepotTentativesConnexion {
  const t = tentativeConnexion;
  return {
    // Un seul calcul en base par essai : deux essais simultanés (même sur deux réplicas)
    // ne peuvent pas lire le même compteur.
    async reserverEssai(cle, maintenant, { echecsAvantBlocage, dureeMs }) {
      const oubli = new Date(maintenant.getTime() - dureeMs).toISOString();
      const fin = new Date(maintenant.getTime() + dureeMs).toISOString();
      const instant = maintenant.toISOString();
      // Lignes périmées (essais oubliés, blocage terminé) : effacées au passage
      await db
        .delete(t)
        .where(
          and(
            sql`${t.dernierEchec} < ${oubli}::timestamptz`,
            or(isNull(t.bloqueJusqua), sql`${t.bloqueJusqua} <= ${instant}::timestamptz`),
          ),
        );
      const bloque = sql`${t.bloqueJusqua} > ${instant}::timestamptz`;
      // Compteur précédent oublié, ou blocage terminé : l'essai repart à 1 (coalesce : sans
      // blocage, bloque_jusqua est null et la comparaison doit valoir faux, pas null)
      const perime = sql`(${t.dernierEchec} < ${oubli}::timestamptz
        or coalesce(${t.bloqueJusqua} <= ${instant}::timestamptz, false))`;
      const [ligne] = await db
        .insert(t)
        .values({ cle, echecs: 1, dernierEchec: maintenant, bloqueJusqua: null })
        .onConflictDoUpdate({
          target: t.cle,
          set: {
            echecs: sql`case when ${bloque} then ${t.echecs} when ${perime} then 1
              else ${t.echecs} + 1 end`,
            dernierEchec: sql`case when ${bloque} then ${t.dernierEchec}
              else ${instant}::timestamptz end`,
            // Plus d'essais en cours ou échoués que permis : essais simultanés -> bloqué
            bloqueJusqua: sql`case when ${bloque} then ${t.bloqueJusqua}
              when not ${perime} and ${t.echecs} + 1 > ${echecsAvantBlocage}::int
              then ${fin}::timestamptz else null end`,
          },
        })
        .returning({ fin: t.bloqueJusqua });
      return ligne.fin;
    },

    async enregistrerEchec(cle, maintenant, { echecsAvantBlocage, dureeMs }) {
      const fin = new Date(maintenant.getTime() + dureeMs).toISOString();
      const [ligne] = await db
        .update(t)
        .set({
          bloqueJusqua: sql`case when ${t.bloqueJusqua} > ${maintenant.toISOString()}::timestamptz
            then ${t.bloqueJusqua} else ${fin}::timestamptz end`,
        })
        .where(and(eq(t.cle, cle), gte(t.echecs, echecsAvantBlocage)))
        .returning({ fin: t.bloqueJusqua });
      return ligne?.fin ?? null;
    },

    async effacer(cle) {
      await db.delete(t).where(eq(t.cle, cle));
    },
  };
}

// US-04b : KYC de l'utilisateur. Les écritures ne touchent qu'un KYC en cours : une fois
// validé, il est figé (traçabilité LCB-FT).
export function depotKyc(db: Db): DepotKyc {
  return {
    async lire(utilisateurId: string): Promise<EtatKyc | null> {
      const [ligne] = await db
        .select({
          statut: kyc.statut,
          etape: kyc.etape,
          reponses: kyc.reponses,
          valideLe: kyc.valideLe,
        })
        .from(kyc)
        .where(eq(kyc.utilisateurId, utilisateurId));
      return ligne ?? null;
    },

    async enregistrer(utilisateurId, etape, reponses, le): Promise<boolean> {
      const lignes = await db
        .insert(kyc)
        .values({ utilisateurId, etape, reponses, creeLe: le, modifieLe: le })
        .onConflictDoUpdate({
          target: kyc.utilisateurId,
          set: { etape, reponses, modifieLe: le },
          setWhere: eq(kyc.statut, 'en_cours'),
        })
        .returning({ id: kyc.id });
      return lignes.length > 0;
    },

    // KYC et pièces dans la même transaction : jamais un KYC validé avec des pièces
    // encore modifiables
    async valider(utilisateurId, le): Promise<boolean> {
      return db.transaction(async (tx) => {
        const lignes = await tx
          .update(kyc)
          .set({ statut: 'complete', etape: ETAPE_RECAPITULATIF, valideLe: le, modifieLe: le })
          .where(and(eq(kyc.utilisateurId, utilisateurId), eq(kyc.statut, 'en_cours')))
          .returning({ id: kyc.id });
        if (lignes.length === 0) return false;
        await tx
          .update(kycPiece)
          .set({ statut: 'en_verification', modifieLe: le })
          .where(eq(kycPiece.utilisateurId, utilisateurId));
        return true;
      });
    },

    async typesPiecesDeposees(utilisateurId: string): Promise<string[]> {
      const lignes = await db
        .select({ type: kycPiece.type })
        .from(kycPiece)
        .where(eq(kycPiece.utilisateurId, utilisateurId));
      return lignes.map((ligne) => ligne.type);
    },
  };
}

// US-04c : pièces justificatives (métadonnées ; les fichiers sont dans R2)
const colonnesPiece = {
  type: kycPiece.type,
  nomFichier: kycPiece.nomFichier,
  format: kycPiece.format,
  taille: kycPiece.taille,
  statut: kycPiece.statut,
  deposeLe: kycPiece.deposeLe,
};

export function depotPieces(db: Db): DepotPieces {
  return {
    async lister(utilisateurId: string): Promise<PieceKyc[]> {
      return db
        .select(colonnesPiece)
        .from(kycPiece)
        .where(eq(kycPiece.utilisateurId, utilisateurId))
        .orderBy(kycPiece.id);
    },

    async enregistrer(utilisateurId, piece, le): Promise<PieceKyc> {
      const valeurs = { ...piece, statut: 'deposee' as const, deposeLe: le, modifieLe: le };
      const [ligne] = await db
        .insert(kycPiece)
        .values({ utilisateurId, ...valeurs })
        .onConflictDoUpdate({ target: [kycPiece.utilisateurId, kycPiece.type], set: valeurs })
        .returning(colonnesPiece);
      return ligne;
    },

    async supprimer(utilisateurId, type): Promise<void> {
      await db
        .delete(kycPiece)
        .where(and(eq(kycPiece.utilisateurId, utilisateurId), eq(kycPiece.type, type)));
    },
  };
}

// US-06 : informations personnelles. Une modification met à jour ensemble les réponses du
// KYC, l'historique et les pièces remplacées (statut « en cours de vérification ») ; les
// anciens fichiers restent dans R2 (contrôle a posteriori).
const colonnesJustificatif = {
  id: justificatif.id,
  nomFichier: justificatif.nomFichier,
  format: justificatif.format,
  taille: justificatif.taille,
  cle: justificatif.cle,
};

export function depotInformations(db: Db): DepotInformations {
  return {
    async lireKyc(utilisateurId) {
      const [ligne] = await db
        .select({ statut: kyc.statut, reponses: kyc.reponses })
        .from(kyc)
        .where(eq(kyc.utilisateurId, utilisateurId));
      return ligne ?? null;
    },

    async pieces(utilisateurId) {
      return db
        .select({ type: kycPiece.type, nomFichier: kycPiece.nomFichier })
        .from(kycPiece)
        .where(eq(kycPiece.utilisateurId, utilisateurId));
    },

    async enregistrerJustificatif(utilisateurId, piece, le) {
      const [ligne] = await db
        .insert(justificatif)
        .values({ utilisateurId, ...piece, deposeLe: le })
        .returning(colonnesJustificatif);
      return ligne as Justificatif;
    },

    async lireJustificatif(utilisateurId, id) {
      const [ligne] = await db
        .select(colonnesJustificatif)
        .from(justificatif)
        .where(and(eq(justificatif.id, id), eq(justificatif.utilisateurId, utilisateurId)));
      return (ligne as Justificatif | undefined) ?? null;
    },

    async appliquer(utilisateurId, modification, le) {
      await db.transaction(async (tx) => {
        if (Object.keys(modification.reponses).length > 0) {
          await tx
            .update(kyc)
            .set({
              reponses: sql`${kyc.reponses} || ${JSON.stringify(modification.reponses)}::jsonb`,
              modifieLe: le,
            })
            .where(eq(kyc.utilisateurId, utilisateurId));
        }
        await tx.insert(historiqueInformation).values(
          modification.historique.map((ligne) => ({
            utilisateurId,
            ...ligne,
            justificatifId: modification.justificatifId,
            modifieLe: le,
          })),
        );
        for (const { type, justificatif: piece } of modification.pieces) {
          const valeurs = {
            nomFichier: piece.nomFichier,
            format: piece.format,
            taille: piece.taille,
            cle: piece.cle,
            statut: 'en_verification' as const,
            deposeLe: le,
            modifieLe: le,
          };
          await tx
            .insert(kycPiece)
            .values({ utilisateurId, type, ...valeurs })
            .onConflictDoUpdate({ target: [kycPiece.utilisateurId, kycPiece.type], set: valeurs });
        }
      });
    },

    async historique(utilisateurId) {
      const lignes = await db
        .select({
          bloc: historiqueInformation.bloc,
          champ: historiqueInformation.champ,
          ancienneValeur: historiqueInformation.ancienneValeur,
          nouvelleValeur: historiqueInformation.nouvelleValeur,
          modifieLe: historiqueInformation.modifieLe,
        })
        .from(historiqueInformation)
        .where(eq(historiqueInformation.utilisateurId, utilisateurId))
        .orderBy(desc(historiqueInformation.modifieLe), desc(historiqueInformation.id));
      return lignes as LigneHistorique[];
    },
  };
}

// US-08 : SCPI du Catalogue, une ligne par SCPI avec son taux N-1, son secteur et son pays
// majoritaires (null si non renseignés : jamais 0), triées selon le choix de l'investisseur
// (US-11) ; valeur absente pour le critère -> fin de liste.
// Conditions SQL des filtres du Catalogue (US-10a, US-10b), sur scpi_catalog c et le taux
// N-1 t. Une comparaison avec une valeur absente (null) est fausse : une SCPI sans valeur
// ne satisfait jamais un filtre actif sur cette donnée.
const PRIX_RECENT = sql`(select p.prix from scpi_prix_part p where p.scpi_id = c.id
  order by p.annee desc limit 1)`;

function liste(valeurs: string[]): SQL {
  return sql.join(
    valeurs.map((v) => sql`${v}`),
    sql`, `,
  );
}

function bornes(colonne: SQL, { min, max }: Plage): SQL[] {
  const conditions: SQL[] = [];
  if (min !== null) conditions.push(sql`${colonne} >= ${min}`);
  if (max !== null) conditions.push(sql`${colonne} <= ${max}`);
  return conditions;
}

// Filtre sur une répartition (secteurs, pays) selon le mode choisi (catalogue/filtres.ts) :
//   au-moins-un : une des valeurs est présente, quel que soit son pourcentage
//   tous        : toutes les valeurs sont présentes
//   uniquement  : au moins une valeur principale (> SEUIL_PRINCIPAL %) et aucune valeur
//                 principale hors du choix ; les valeurs minoritaires sont ignorées
function conditionRepartition(table: SQL, colonne: SQL, valeurs: string[], mode: Mode): SQL {
  const parmi = sql`r.${colonne} in (${liste(valeurs)})`;
  const de = sql`from ${table} r where r.scpi_id = c.id`;
  if (mode === 'tous') {
    return sql`(select count(distinct r.${colonne}) ${de} and ${parmi}) = ${valeurs.length}`;
  }
  if (mode === 'uniquement') {
    const principal = sql`r.pourcentage > ${SEUIL_PRINCIPAL}`;
    return sql`(exists (select 1 ${de} and ${principal} and ${parmi})
      and not exists (select 1 ${de} and ${principal} and not ${parmi}))`;
  }
  return sql`exists (select 1 ${de} and ${parmi})`;
}

// SCPI dont la capitalisation est dans la tranche (bornes : min inclus, max exclu)
function conditionTranche(t: (typeof TRANCHES_CAPITALISATION)[number]): SQL {
  const parties = [sql`c.capitalisation is not null`];
  if (t.min !== null) parties.push(sql`c.capitalisation >= ${t.min}`);
  if (t.max !== null) parties.push(sql`c.capitalisation < ${t.max}`);
  const et = sql` and `;
  return sql`(${sql.join(parties, et)})`;
}

function conditionsFiltres(filtres: FiltresCatalogue): SQL {
  const conditions: SQL[] = [];
  if (filtres.categories.length) {
    conditions.push(
      conditionRepartition(
        sql`scpi_secteurs`,
        sql`secteur::text`,
        filtres.categories,
        filtres.modeCategories,
      ),
    );
  }
  if (filtres.pays.length) {
    conditions.push(
      conditionRepartition(sql`scpi_localisation`, sql`pays`, filtres.pays, filtres.modePays),
    );
  }
  if (filtres.gerants.length) {
    conditions.push(sql`trim(c.gerant) in (${liste(filtres.gerants)})`);
  }
  if (filtres.capitalisations.length) {
    const tranches = TRANCHES_CAPITALISATION.filter((t) =>
      filtres.capitalisations.includes(t.code),
    ).map(conditionTranche);
    conditions.push(sql`(${sql.join(tranches, sql` or `)})`);
  }
  conditions.push(
    ...bornes(sql`t.taux`, filtres.taux),
    ...bornes(PRIX_RECENT, filtres.prix),
    ...bornes(sql`c.frais_souscription`, filtres.frais),
    ...bornes(sql`c.minimum_souscription`, filtres.minimum),
    ...bornes(sql`c.frais_gestion`, filtres.fraisGestion),
    ...bornes(sql`c.delai_jouissance`, filtres.jouissance),
  );
  // SCPI-252 : cashbacks choisis (au moins un) ; 0 = aucun cashback (0 % ou non renseigné)
  if (filtres.cashback.length) {
    conditions.push(
      sql`coalesce(c.cashback, 0) in (${sql.join(
        filtres.cashback.map((v) => sql`${v}`),
        sql`, `,
      )})`,
    );
  }
  if (filtres.frequences.length) {
    conditions.push(sql`c.frequence::text in (${liste(filtres.frequences)})`);
  }
  if (filtres.demembrement) conditions.push(sql`c.demembrement = true`);
  if (filtres.versementProgramme) conditions.push(sql`c.versement_programme = true`);
  return conditions.length ? sql.join(conditions, sql` and `) : sql`true`;
}

// US-11 : colonne de la liste du Catalogue pour chaque critère de tri (catalogue/tri.ts).
// Valeur manquante (null) en fin de liste dans les deux sens (nulls last), égalité ->
// ordre alphabétique du nom. Pays et secteur : ceux affichés (majoritaires).
const COLONNES_TRI: Record<CritereTri, string> = {
  taux: 'x."tauxDistribution"',
  capitalisation: 'x.capitalisation',
  pays: 'x."zoneGeographique"',
  secteur: 'x.categorie',
  gerant: 'x.gerant',
  nom: 'x.nom',
};

// AN-13 : critères texte triés sans tenir compte des majuscules ni des accents
// (« Ncap Continent » avant « NCap Education Sante »), comme la recherche (sansAccents)
const CRITERES_TEXTE: ReadonlySet<CritereTri> = new Set(['pays', 'secteur', 'gerant', 'nom']);

// Cartes du Catalogue qui satisfont les conditions (filtres ou recherche par nom), triées
// selon `tri` (US-11 ; par défaut taux N-1 décroissant) : valeur manquante en fin de
// liste, égalité -> ordre alphabétique du nom. avant : critère de tri placé avant le tri
// choisi (recherche : exactes avant approchantes)
function cartesCatalogue(
  anneeTaux: number,
  conditions: SQL,
  limite: number,
  decalage: number,
  tri: TriCatalogue = TRI_PAR_DEFAUT,
  avant: SQL = sql``,
) {
  const brute = sql.raw(COLONNES_TRI[tri.critere]);
  const colonne = CRITERES_TEXTE.has(tri.critere) ? sansAccents(brute) : brute;
  const sens = sql.raw(tri.sens === 'asc' ? 'asc' : 'desc');
  return sql`
    select * from (
      select c.id,
             c.nom,
             nullif(trim(c.gerant), '') as gerant,
             t.taux::float8 as "tauxDistribution",
             c.capitalisation,
             c.minimum_souscription as "minimumSouscription",
             c.cashback,
             (select s.secteur::text from scpi_secteurs s where s.scpi_id = c.id
               order by s.pourcentage desc, s.secteur limit 1) as categorie,
             (select l.pays from scpi_localisation l where l.scpi_id = c.id
               order by l.pourcentage desc, l.pays limit 1) as "zoneGeographique"
      from scpi_catalog c
      left join scpi_taux_distribution t on t.scpi_id = c.id and t.annee = ${anneeTaux}
      where ${conditions}
    ) x
    order by ${avant}${colonne} ${sens} nulls last, ${sansAccents(sql`x.nom`)}, x.nom, x.id
    limit ${limite} offset ${decalage}`;
}

// AN-12 : colonne texte sans accents ni majuscules, comme normaliser() côté JS (sans
// l'extension unaccent) : lettres accentuées -> translate(), ligatures -> replace(), lower()
// en dernier
function sansAccents(colonne: SQL): SQL {
  let expression = sql`translate(${colonne}, ${LETTRES_ACCENTUEES}, ${LETTRES_SANS_ACCENT})`;
  for (const [ligature, lettres] of LIGATURES) {
    expression = sql`replace(${expression}, ${ligature}, ${lettres})`;
  }
  return sql`lower(${expression})`;
}

export function depotCatalogue(db: Db): DepotCatalogue {
  return {
    async compter(anneeTaux, filtres): Promise<number> {
      const resultat = await db.execute<{ total: number }>(sql`
        select count(*)::int as total
        from scpi_catalog c
        left join scpi_taux_distribution t on t.scpi_id = c.id and t.annee = ${anneeTaux}
        where ${conditionsFiltres(filtres)}`);
      return resultat.rows[0].total;
    },

    async lister(anneeTaux, limite, decalage, filtres, tri): Promise<ScpiCatalogue[]> {
      const resultat = await db.execute<ScpiCatalogue>(
        cartesCatalogue(anneeTaux, conditionsFiltres(filtres), limite, decalage, tri),
      );
      return resultat.rows;
    },

    // Valeurs du panneau des filtres : secteurs, pays et sociétés de gestion présents,
    // bornes des curseurs sur les valeurs renseignées
    async valeursFiltres(anneeTaux): Promise<ValeursFiltres> {
      const textes = async (requete: SQL) =>
        (await db.execute<{ valeur: string }>(requete)).rows.map((r) => r.valeur);
      // AN-16 : tranches de capitalisation et cashbacks d'au moins une SCPI (0 = aucun
      // cashback : 0 % ou non renseigné, comme le filtre)
      const tranche = sql.join(
        TRANCHES_CAPITALISATION.map((t) => sql`when ${conditionTranche(t)} then ${t.code}`),
        sql` `,
      );
      const [categories, pays, gerants, frequences, nombres, codes, remises] = await Promise.all([
        textes(sql`select distinct secteur::text as valeur from scpi_secteurs order by 1`),
        textes(sql`select distinct pays as valeur from scpi_localisation order by 1`),
        textes(sql`select distinct trim(gerant) as valeur from scpi_catalog
          where trim(gerant) <> '' order by 1`),
        textes(sql`select distinct frequence::text as valeur from scpi_catalog
          where frequence is not null order by 1`),
        db.execute<Record<string, number | null>>(sql`
          select min(t.taux)::float8 as "tauxMin", max(t.taux)::float8 as "tauxMax",
                 min(p.prix)::float8 as "prixMin", max(p.prix)::float8 as "prixMax",
                 min(c.frais_souscription)::float8 as "fraisMin",
                 max(c.frais_souscription)::float8 as "fraisMax",
                 min(c.minimum_souscription)::float8 as "minimumMin",
                 max(c.minimum_souscription)::float8 as "minimumMax",
                 min(c.frais_gestion)::float8 as "fraisGestionMin",
                 max(c.frais_gestion)::float8 as "fraisGestionMax",
                 min(c.delai_jouissance)::float8 as "jouissanceMin",
                 max(c.delai_jouissance)::float8 as "jouissanceMax"
          from scpi_catalog c
          left join scpi_taux_distribution t on t.scpi_id = c.id and t.annee = ${anneeTaux}
          left join lateral (select p.prix from scpi_prix_part p where p.scpi_id = c.id
            order by p.annee desc limit 1) p on true`),
        textes(sql`select distinct (case ${tranche} end) as valeur from scpi_catalog c
          where c.capitalisation is not null`),
        textes(sql`select distinct coalesce(cashback, 0)::float8 as valeur from scpi_catalog
          order by 1`),
      ]);
      const n = nombres.rows[0];
      const plage = (nom: string): Plage => ({ min: n[`${nom}Min`], max: n[`${nom}Max`] });
      return {
        categories,
        pays,
        gerants,
        taux: plage('taux'),
        prix: plage('prix'),
        frais: plage('frais'),
        minimum: plage('minimum'),
        fraisGestion: plage('fraisGestion'),
        jouissance: plage('jouissance'),
        frequences,
        tranchesCapitalisation: codes.filter(Boolean),
        cashbacks: remises.map(Number),
      };
    },

    // Date de mise à jour des données = fin du dernier import réussi (US-07a)
    async dateDernierImport(): Promise<Date | null> {
      const [ligne] = await db
        .select({ fin: max(TABLE_IMPORT_RAPPORT.fin) })
        .from(TABLE_IMPORT_RAPPORT)
        .where(eq(TABLE_IMPORT_RAPPORT.statut, 'reussi'));
      return ligne?.fin ?? null;
    },

    // Recherche (US-12) : nom et société de gestion des SCPI qui satisfont les filtres ; la
    // correspondance avec le texte tapé est calculée par le service (recherche-approchee.ts)
    async candidatsRecherche(anneeTaux, filtres): Promise<Candidat[]> {
      const resultat = await db.execute<Candidat>(sql`
        select c.id, c.nom, nullif(trim(c.gerant), '') as gerant
        from scpi_catalog c
        left join scpi_taux_distribution t on t.scpi_id = c.id and t.annee = ${anneeTaux}
        where ${conditionsFiltres(filtres)}
        order by c.id`);
      return resultat.rows;
    },

    // Cartes des SCPI trouvées : les exactes d'abord, puis les approchantes, chaque groupe
    // dans l'ordre du tri choisi (même carte et même tri que le Catalogue)
    async cartesRecherche(anneeTaux, exacts, approchants, limite, tri): Promise<ScpiCatalogue[]> {
      if (exacts.length + approchants.length === 0) return [];
      const liste = (ids: number[]) =>
        sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        );
      const toutes = [...exacts, ...approchants];
      const exacte = exacts.length > 0 ? sql`x.id in (${liste(exacts)})` : sql`false`;
      const resultat = await db.execute<ScpiCatalogue>(
        cartesCatalogue(
          anneeTaux,
          sql`c.id in (${liste(toutes)})`,
          limite,
          0,
          tri,
          sql`case when ${exacte} then 0 else 1 end, `,
        ),
      );
      return resultat.rows;
    },
  };
}

// US-04 : SCPI du comparateur, triées par nom. Dernier taux connu (année la plus récente),
// prix de part de l'année la plus récente - 5 à la plus récente, pays et secteur les plus
// représentés (à égalité : ordre alphabétique) ; null si non renseigné, jamais 0.
export function depotComparaison(db: Db): DepotComparaison {
  return {
    async lister(): Promise<LigneComparable[]> {
      const resultat = await db.execute<LigneComparable>(sql`
        select c.id,
               c.nom,
               t.taux::float8 as "tauxDistribution",
               t.annee as "anneeTaux",
               coalesce((
                 select json_agg(json_build_object('annee', p.annee, 'prix', p.prix::float8)
                          order by p.annee)
                 from scpi_prix_part p
                 where p.scpi_id = c.id
                   and p.annee >= (select max(r.annee) from scpi_prix_part r
                                   where r.scpi_id = c.id) - ${DUREE_EVOLUTION}
               ), '[]') as prix,
               c.minimum_souscription as minimum,
               c.capitalisation,
               c.frais_souscription as "fraisSouscription",
               c.frais_gestion as "fraisGestion",
               c.delai_jouissance as "delaiJouissance",
               c.frequence::text as frequence,
               c.demembrement,
               c.versement_programme as "versementProgramme",
               (select json_build_object('libelle', l.pays, 'part', l.pourcentage::float8)
                from scpi_localisation l where l.scpi_id = c.id
                order by l.pourcentage desc, l.pays limit 1) as "paysPrincipal",
               (select json_build_object('libelle', s.secteur, 'part', s.pourcentage::float8)
                from scpi_secteurs s where s.scpi_id = c.id
                order by s.pourcentage desc, s.secteur limit 1) as "secteurPrincipal"
        from scpi_catalog c
        left join lateral (
          select d.taux, d.annee from scpi_taux_distribution d where d.scpi_id = c.id
          order by d.annee desc nulls last limit 1
        ) t on true
        order by c.nom, c.id`);
      return resultat.rows;
    },
  };
}

// US-08 : SCPI de la simulation, triées par nom : prix de part le plus récent, dernier taux
// de distribution connu, minimum, délai de jouissance et décotes de démembrement
export function depotSimulation(db: Db): DepotSimulation {
  return {
    async lister(): Promise<LigneSimulable[]> {
      const resultat = await db.execute<LigneSimulable>(sql`
        select c.id,
               c.nom,
               (select p.prix::float8 from scpi_prix_part p where p.scpi_id = c.id
                order by p.annee desc limit 1) as "prixPart",
               (select d.taux::float8 from scpi_taux_distribution d where d.scpi_id = c.id
                order by d.annee desc nulls last limit 1) as "tauxDistribution",
               c.minimum_souscription as minimum,
               c.delai_jouissance as "delaiJouissance",
               c.demembrement,
               coalesce((select json_agg(json_build_object('duree', x.duree,
                                                           'partNuePropriete', x.decote)
                                         order by x.duree)
                         from scpi_decote_demembrement x where x.scpi_id = c.id), '[]')
                 as decotes,
               coalesce((select json_agg(json_build_object('libelle', l.pays,
                                                           'part', l.pourcentage::float8)
                                         order by l.pourcentage desc, l.pays)
                         from scpi_localisation l where l.scpi_id = c.id), '[]') as pays,
               coalesce((select json_agg(json_build_object('libelle', s.secteur::text,
                                                           'part', s.pourcentage::float8)
                                         order by s.pourcentage desc, s.secteur::text)
                         from scpi_secteurs s where s.scpi_id = c.id), '[]') as secteurs
        from scpi_catalog c
        order by c.nom, c.id`);
      return resultat.rows;
    },
  };
}

// US-02 : fiche d'une SCPI avec ses historiques et ses répartitions. IBAN et BIC jamais
// lus. Une donnée absente reste null, jamais 0.
export function depotFiche(db: Db): DepotFiche {
  return {
    async lire(id: number): Promise<LigneFiche | null> {
      const resultat = await db.execute<LigneFiche>(sql`
        select c.id,
               c.nom,
               c.gerant,
               c.frequence::text as frequence,
               c.capitalisation,
               c.minimum_souscription as minimum,
               c.frais_souscription as "fraisSouscription",
               c.frais_gestion as "fraisGestion",
               c.delai_jouissance as "delaiJouissance",
               c.frequence::text as frequence,
               c.cashback,
               c.versement_programme as "versementProgramme",
               c.demembrement,
               coalesce((select json_agg(json_build_object('duree', x.duree,
                                                           'partNuePropriete', x.decote))
                         from scpi_decote_demembrement x where x.scpi_id = c.id), '[]')
                 as decotes,
               c.publicite,
               coalesce((select json_agg(json_build_object('annee', p.annee,
                                                           'valeur', p.prix::float8))
                         from scpi_prix_part p where p.scpi_id = c.id), '[]') as prix,
               coalesce((select json_agg(json_build_object('annee', t.annee,
                                                           'valeur', t.taux::float8))
                         from scpi_taux_distribution t
                         where t.scpi_id = c.id and t.annee is not null), '[]') as taux,
               coalesce((select json_agg(json_build_object('annee', v.annee,
                                                           'valeur', v.valeur::float8))
                         from scpi_valeur_recon v where v.scpi_id = c.id), '[]')
                 as "valeursReconstitution",
               coalesce((select json_agg(json_build_object('libelle', l.pays,
                                                           'part', l.pourcentage::float8))
                         from scpi_localisation l where l.scpi_id = c.id), '[]') as pays,
               coalesce((select json_agg(json_build_object('libelle', s.secteur::text,
                                                           'part', s.pourcentage::float8))
                         from scpi_secteurs s where s.scpi_id = c.id), '[]') as secteurs
        from scpi_catalog c
        where c.id = ${id}`);
      return resultat.rows[0] ?? null;
    },

    async estSupprimee(id: number): Promise<boolean> {
      const [ligne] = await db
        .select({ id: TABLE_SCPI_SUPPRIMEE.id })
        .from(TABLE_SCPI_SUPPRIMEE)
        .where(eq(TABLE_SCPI_SUPPRIMEE.scpi_id, id))
        .limit(1);
      return ligne !== undefined;
    },
  };
}

// Outil de test de l'import du catalogue (dev) : rapports d'exécution complets et
// catalogue avec toutes ses tables liées, pour diagnostiquer
export function depotOutilsImport(db: Db): DepotOutilsImport {
  const rapports = (limite: number) =>
    db
      .select()
      .from(TABLE_IMPORT_RAPPORT)
      .orderBy(desc(TABLE_IMPORT_RAPPORT.debut), desc(TABLE_IMPORT_RAPPORT.id))
      .limit(limite);
  return {
    rapports,
    async dernierRapport() {
      const [rapport] = await rapports(1);
      return rapport ?? null;
    },
    catalogue() {
      return db.query.TABLE_SCPI_CATALOG.findMany({
        orderBy: [asc(TABLE_SCPI_CATALOG.nom)],
        with: {
          taux_distribution: true,
          localisation: true,
          secteurs: true,
          prix_part: true,
          valeur_reconstitution: true,
          decote_demembrement: true,
        },
      });
    },
  };
}

// US-06 (SCPI-255) : informations fiscales, une ligne par utilisateur au plus
export function depotFiscalite(db: Db): DepotFiscalite {
  return {
    async lire(utilisateurId) {
      const [ligne] = await db
        .select({
          revenuNetImposable: informationFiscale.revenuNetImposable,
          situationFamiliale: informationFiscale.situationFamiliale,
          nombreEnfants: informationFiscale.nombreEnfants,
          parentIsole: informationFiscale.parentIsole,
        })
        .from(informationFiscale)
        .where(eq(informationFiscale.utilisateurId, utilisateurId));
      return ligne
        ? { ...ligne, situationFamiliale: ligne.situationFamiliale as SituationFamiliale }
        : null;
    },
    async enregistrer(utilisateurId, informations) {
      await db
        .insert(informationFiscale)
        .values({ utilisateurId, ...informations })
        .onConflictDoUpdate({
          target: informationFiscale.utilisateurId,
          set: { ...informations, misAJourLe: new Date() },
        });
    },
    async effacer(utilisateurId) {
      await db
        .delete(informationFiscale)
        .where(eq(informationFiscale.utilisateurId, utilisateurId));
    },
  };
}

// US-07 / US-09 : paramètres de l'estimation fiscale (barème : constantes de
// fiscalite/bareme.ts ; prélèvements sociaux et taux forfaitaire : table parametre_fiscal)
// et part « France » de la répartition géographique des SCPI
export function depotEstimation(db: Db): DepotEstimation {
  return {
    async lireParametres(): Promise<Parametres> {
      const valeurs = await db.execute<{ cle: string; valeur: number }>(sql`
        select cle, valeur::float8 as valeur from parametre_fiscal`);
      const parametre = (cle: string) => {
        const ligne = valeurs.rows.find((v) => v.cle === cle);
        if (!ligne) throw new Error(`Paramètre fiscal manquant : ${cle}`);
        return ligne.valeur;
      };
      return {
        bareme: BAREME_2026,
        prelevementsSociaux: parametre('prelevements_sociaux'),
        tauxForfaitaire: parametre('taux_forfaitaire'),
      };
    },
    async partsFrance(ids) {
      if (ids.length === 0) return new Map();
      // Sans aucune ligne de répartition : null ; avec une répartition sans France : 0
      const resultat = await db.execute<{ id: number; partFrance: number | null }>(sql`
        select c.id,
               case when exists (select 1 from scpi_localisation l where l.scpi_id = c.id)
                    then coalesce((select sum(l.pourcentage)::float8 from scpi_localisation l
                                   where l.scpi_id = c.id and trim(l.pays) = 'France'), 0)
               end as "partFrance"
        from scpi_catalog c
        where c.id in (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})`);
      return new Map(resultat.rows.map((l) => [l.id, l.partFrance]));
    },
  };
}

// US-11 (SCPI-259) : dossiers d'investissement. Conditions de la SCPI lues au moment de la
// demande (prix de part de l'année la plus récente) ; un dossier n'est lu que par son
// investisseur (cloisonnement, EN-02 règle 3). Société de gestion lue dans le catalogue
// (null si la SCPI en a été retirée depuis).
export function depotDemandes(db: Db): DepotDemandes {
  return {
    async kycComplet(utilisateurId) {
      const [ligne] = await db
        .select({ id: kyc.id })
        .from(kyc)
        .where(and(eq(kyc.utilisateurId, utilisateurId), eq(kyc.statut, 'complete')));
      return ligne !== undefined;
    },
    // AN-01 : même règle que « valide » du formulaire investisseur (depotProfils)
    profilValide: (utilisateurId) => depotProfils(db).existe(utilisateurId),
    async conditions(scpiId) {
      const resultat = await db.execute<ConditionsScpi>(sql`
        select c.id,
               c.nom,
               c.minimum_souscription::float8 as minimum,
               (select p.prix::float8 from scpi_prix_part p
                 where p.scpi_id = c.id order by p.annee desc limit 1) as "prixPart",
               c.demembrement,
               coalesce((select json_agg(json_build_object('duree', x.duree,
                                                           'partNuePropriete', x.decote))
                         from scpi_decote_demembrement x where x.scpi_id = c.id), '[]')
                 as decotes
        from scpi_catalog c
        where c.id = ${scpiId}`);
      return resultat.rows[0] ?? null;
    },
    async creer(dossier) {
      const [ligne] = await db
        .insert(dossierInvestissement)
        .values(dossier)
        .returning({ id: dossierInvestissement.id });
      return ligne.id;
    },
    async lire(utilisateurId, id) {
      const [ligne] = await db
        .select({
          id: dossierInvestissement.id,
          scpiId: dossierInvestissement.scpiId,
          scpiNom: dossierInvestissement.scpiNom,
          gerant: TABLE_SCPI_CATALOG.gerant,
          nombreParts: dossierInvestissement.nombreParts,
          prixPart: dossierInvestissement.prixPart,
          montant: dossierInvestissement.montant,
          type: dossierInvestissement.type,
          dureeDemembrement: dossierInvestissement.dureeDemembrement,
          statut: dossierInvestissement.statut,
          demandeLe: dossierInvestissement.demandeLe,
          // US-16 : informations de suivi
          accuseReceptionLe: dossierInvestissement.accuseReceptionLe,
          motifRefus: dossierInvestissement.motifRefus,
          ibanPaiement: dossierInvestissement.ibanPaiement,
          bicPaiement: dossierInvestissement.bicPaiement,
          referenceVirement: dossierInvestissement.referenceVirement,
          jouissanceLe: dossierInvestissement.jouissanceLe,
        })
        .from(dossierInvestissement)
        .leftJoin(TABLE_SCPI_CATALOG, eq(TABLE_SCPI_CATALOG.id, dossierInvestissement.scpiId))
        .where(
          and(
            eq(dossierInvestissement.id, id),
            eq(dossierInvestissement.utilisateurId, utilisateurId),
          ),
        );
      return ligne ?? null;
    },
  };
}

// US-20 (SCPI-267) : dossiers de l'investisseur pour son portefeuille (et seulement les
// siens, EN-02 règle 3), avec la société de gestion (null si la SCPI a été retirée du
// catalogue), la fréquence de versement des revenus (US-23, null si inconnue) et le dernier
// taux de distribution connu de la SCPI (revenus mensuels, C6)
export function depotPortefeuille(db: Db): DepotPortefeuille {
  return {
    async investissements(utilisateurId) {
      const { rows } = await db.execute<LigneInvestissement>(sql`
        select d.id::float8 as id,
               d.scpi_id as "scpiId",
               d.scpi_nom as "scpiNom",
               c.gerant,
               c.frequence::text as frequence,
               d.nombre_parts as "nombreParts",
               d.montant::float8 as montant,
               d.type,
               d.mode,
               d.statut,
               d.demande_le as "demandeLe",
               d.jouissance_le::text as "jouissanceLe",
               d.reference_virement as "referenceVirement",
               d.motif_refus as "motifRefus",
               (select t.taux::float8 from scpi_taux_distribution t
                 where t.scpi_id = d.scpi_id
                 order by t.annee desc nulls last, t.id desc limit 1) as "tauxDistribution",
               coalesce((select json_agg(json_build_object('pays', l.pays,
                                  'pourcentage', l.pourcentage::float8)
                                  order by l.pourcentage desc, l.pays)
                           from scpi_localisation l where l.scpi_id = d.scpi_id),
                        '[]'::json) as pays,
               coalesce((select json_agg(json_build_object('secteur', s.secteur,
                                  'pourcentage', s.pourcentage::float8)
                                  order by s.pourcentage desc, s.secteur)
                           from scpi_secteurs s where s.scpi_id = d.scpi_id),
                        '[]'::json) as secteurs
        from dossier_investissement d
        left join scpi_catalog c on c.id = d.scpi_id
        where d.utilisateur_id = ${utilisateurId}`);
      return rows.map((ligne) => ({ ...ligne, demandeLe: new Date(ligne.demandeLe) }));
    },
  };
}

// US-21 (SCPI-268) : versements programmés de l'investisseur, pour le portefeuille
export function depotVersementsPortefeuille(db: Db): DepotVersementsPortefeuille {
  return {
    async versements(utilisateurId) {
      const { rows } = await db.execute<LigneVersement>(sql`
        select v.id::float8 as id,
               v.scpi_id as "scpiId",
               v.scpi_nom as "scpiNom",
               v.nombre_parts as "nombreParts",
               v.montant::float8 as montant,
               v.intervalle_mois as "intervalleMois",
               v.prochaine_echeance_le::text as "prochaineEcheanceLe",
               v.cumul_verse::float8 as "cumulVerse",
               v.statut,
               v.dernier_prelevement_le::text as "dernierPrelevementLe",
               v.dernier_prelevement_resultat as "dernierPrelevementResultat",
               v.dernier_prelevement_motif as "dernierPrelevementMotif"
        from versement_programme v
        where v.utilisateur_id = ${utilisateurId}`);
      return rows;
    },
  };
}

// US-12 : dossiers à transmettre à la SCPI partenaire (src/transmission/). Dossier
// ponctuel, « Demande envoyée », pas encore transmis, SCPI avec un code.
const A_TRANSMETTRE = sql`d.transmis_le is null
  and d.statut = 'demande_envoyee'
  and d.mode = 'ponctuel'`;

type LigneATransmettre = Omit<
  DossierATransmettre,
  'email' | 'reponsesKyc' | 'profil' | 'pieces'
> & { utilisateurId: string };

export function depotTransmission(db: Db): DepotTransmission {
  return {
    async transmettreProchain(publier) {
      return db.transaction(async (tx) => {
        // skip locked : un dossier pris par un autre serveur est ignoré ; celui-ci reste
        // verrouillé jusqu'à la fin de la transaction (publication + transmis_le)
        const { rows } = await tx.execute<LigneATransmettre>(sql`
          select d.id::float8 as id,
                 d.id_message as "idMessage",
                 c.code as "codeScpi",
                 d.scpi_nom as "scpiNom",
                 c.delai_jouissance as "delaiJouissance",
                 d.nombre_parts as "nombreParts",
                 d.prix_part::float8 as "prixPart",
                 d.montant::float8 as montant,
                 d.type,
                 d.duree_demembrement as "dureeDemembrement",
                 d.demande_le as "demandeLe",
                 d.utilisateur_id as "utilisateurId"
          from dossier_investissement d
          join scpi_catalog c on c.id = d.scpi_id
          where ${A_TRANSMETTRE} and c.code is not null
          order by d.demande_le, d.id
          limit 1
          for update of d skip locked`);
        const ligne = rows[0];
        if (!ligne) return false;
        const { utilisateurId, ...dossier } = ligne;

        const [compte] = await tx
          .select({ email: authUser.email })
          .from(authUser)
          .where(eq(authUser.id, utilisateurId));
        const [formulaire] = await tx
          .select({ reponses: kyc.reponses })
          .from(kyc)
          .where(eq(kyc.utilisateurId, utilisateurId));
        // Profil investisseur validé le plus récent (une ligne par validation, US-05d)
        const [profil] = await tx
          .select({
            profil: profilInvestisseur.profil,
            score: profilInvestisseur.score,
            versionQuestionnaire: profilInvestisseur.versionQuestionnaire,
            valideLe: profilInvestisseur.valideLe,
          })
          .from(profilInvestisseur)
          .where(eq(profilInvestisseur.utilisateurId, utilisateurId))
          .orderBy(desc(profilInvestisseur.valideLe), desc(profilInvestisseur.id))
          .limit(1);
        const pieces = await tx
          .select({ type: kycPiece.type, nomFichier: kycPiece.nomFichier })
          .from(kycPiece)
          .where(eq(kycPiece.utilisateurId, utilisateurId))
          .orderBy(asc(kycPiece.id));

        await publier({
          ...dossier,
          demandeLe: new Date(dossier.demandeLe),
          email: compte?.email ?? '',
          reponsesKyc: formulaire?.reponses ?? {},
          profil: profil ?? null,
          pieces,
        });
        // Heure réelle de la publication (now() donnerait le début de la transaction, avant
        // une éventuelle attente du retour de Kafka)
        await tx
          .update(dossierInvestissement)
          .set({ transmisLe: sql`clock_timestamp()` })
          .where(eq(dossierInvestissement.id, dossier.id));
        return true;
      });
    },
    async enAttenteSansCode() {
      const { rows } = await db.execute<{ n: number }>(sql`
        select count(*)::int as n
        from dossier_investissement d
        left join scpi_catalog c on c.id = d.scpi_id
        where ${A_TRANSMETTRE} and c.code is null`);
      return rows[0]?.n ?? 0;
    },
  };
}

// US-13 (SCPI-261) : accusé de réception de la SCPI partenaire. Le dossier est verrouillé
// pendant la transaction (deux accusés traités en même temps ne se mélangent pas).
export function depotAccuseReception(db: Db): DepotAccuseReception {
  return {
    async enregistrer(accuse, topic) {
      return db.transaction(async (tx) => {
        const [dossier] = await tx
          .select({ statut: dossierInvestissement.statut })
          .from(dossierInvestissement)
          .where(eq(dossierInvestissement.id, accuse.idDossier))
          .for('update');
        if (!dossier) return 'dossier_inconnu';

        // Règle C3 : un idMessage déjà traité n'a aucun effet
        const nouveau = await tx
          .insert(messageRecu)
          .values({ idMessage: accuse.idMessage, topic })
          .onConflictDoNothing()
          .returning({ idMessage: messageRecu.idMessage });
        if (nouveau.length === 0) return 'doublon';

        const avance = dossier.statut === 'demande_envoyee';
        await tx
          .update(dossierInvestissement)
          .set({
            accuseReceptionLe: accuse.dateReception,
            ...(avance && { statut: 'demande_recue' as const }),
            modifieLe: sql`now()`,
          })
          .where(eq(dossierInvestissement.id, accuse.idDossier));
        return avance ? 'statut_change' : 'date_seule';
      });
    },
  };
}

// US-14 (SCPI-262) : décision de la SCPI partenaire. Dossier verrouillé pendant la
// transaction ; idMessage retenu seulement si la décision est appliquée (un message rejeté
// ne modifie rien, règle C3).
const STATUTS_EN_ATTENTE_DE_DECISION = new Set(['demande_envoyee', 'demande_recue']);

// Transaction en cours (même requêtes que db)
type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];
type ChangementsDossier = Partial<typeof dossierInvestissement.$inferInsert>;

// Changements du dossier selon la décision, ou null si la référence de virement fixée par
// la SCPI est déjà attribuée à un autre dossier (le paiement ne pourrait pas être rapproché)
async function changementsDecision(
  tx: Transaction,
  decision: Decision,
): Promise<ChangementsDossier | null> {
  if (decision.decision === 'REFUSEE') {
    return { statut: 'refusee', motifRefus: decision.motif };
  }
  const prise = await tx
    .select({ id: dossierInvestissement.id })
    .from(dossierInvestissement)
    .where(eq(dossierInvestissement.referenceVirement, decision.reference))
    .limit(1);
  if (prise.length > 0) return null;
  return {
    statut: 'acceptee_attente_paiement',
    ibanPaiement: decision.iban,
    bicPaiement: decision.bic,
    referenceVirement: decision.reference,
  };
}

export function depotDecision(db: Db): DepotDecision {
  return {
    async enregistrer(decision, topic) {
      return db.transaction(async (tx) => {
        const [dossier] = await tx
          .select({ statut: dossierInvestissement.statut })
          .from(dossierInvestissement)
          .where(eq(dossierInvestissement.id, decision.idDossier))
          .for('update');
        if (!dossier) return 'dossier_inconnu';

        // Règle C3 : un idMessage déjà traité n'a aucun effet (avant le contrôle du statut :
        // le doublon d'une décision appliquée trouve le dossier déjà décidé)
        const [dejaTraite] = await tx
          .select({ idMessage: messageRecu.idMessage })
          .from(messageRecu)
          .where(eq(messageRecu.idMessage, decision.idMessage));
        if (dejaTraite) return 'doublon';
        if (!STATUTS_EN_ATTENTE_DE_DECISION.has(dossier.statut)) return 'deja_decide';

        const changements = await changementsDecision(tx, decision);
        if (!changements) return 'reference_prise';

        const nouveau = await tx
          .insert(messageRecu)
          .values({ idMessage: decision.idMessage, topic })
          .onConflictDoNothing()
          .returning({ idMessage: messageRecu.idMessage });
        if (nouveau.length === 0) return 'doublon';

        await tx
          .update(dossierInvestissement)
          .set({ ...changements, modifieLe: sql`now()` })
          .where(eq(dossierInvestissement.id, decision.idDossier));
        return decision.decision === 'ACCEPTEE' ? 'acceptee' : 'refusee';
      });
    },
  };
}

// US-15 (SCPI-263) : paiement reçu par la SCPI partenaire. Dossier retrouvé par sa référence
// de virement et verrouillé pendant la transaction ; idMessage retenu seulement si le
// paiement est appliqué (un message rejeté ne modifie rien, règle C3). Date de paiement
// enregistrée à minuit, heure de Paris.
export function depotPaiement(db: Db): DepotPaiement {
  return {
    async enregistrer(paiement, topic) {
      return db.transaction(async (tx) => {
        const [dossier] = await tx
          .select({ id: dossierInvestissement.id, statut: dossierInvestissement.statut })
          .from(dossierInvestissement)
          .where(eq(dossierInvestissement.referenceVirement, paiement.reference))
          .for('update');
        if (!dossier) return 'reference_inconnue';

        // Règle C3 : un idMessage déjà traité n'a aucun effet (avant le contrôle du statut :
        // le doublon d'un paiement appliqué trouve le dossier déjà actif)
        const [dejaTraite] = await tx
          .select({ idMessage: messageRecu.idMessage })
          .from(messageRecu)
          .where(eq(messageRecu.idMessage, paiement.idMessage));
        if (dejaTraite) return 'doublon';
        if (dossier.statut !== 'acceptee_attente_paiement') return 'statut_incompatible';

        const nouveau = await tx
          .insert(messageRecu)
          .values({ idMessage: paiement.idMessage, topic })
          .onConflictDoNothing()
          .returning({ idMessage: messageRecu.idMessage });
        if (nouveau.length === 0) return 'doublon';

        await tx
          .update(dossierInvestissement)
          .set({
            statut: 'investissement_actif',
            paiementLe: sql`(${paiement.datePaiement}::date)::timestamp at time zone 'Europe/Paris'`,
            jouissanceLe: paiement.dateJouissance,
            modifieLe: sql`now()`,
          })
          .where(eq(dossierInvestissement.id, dossier.id));
        return 'paye';
      });
    },
  };
}

// US-18 (SCPI-266) : résultat d'un prélèvement de versement programmé, en une transaction
// (versement verrouillé : deux prélèvements du même versement ne se croisent pas)
export function depotPrelevement(db: Db): DepotPrelevement {
  return {
    async enregistrer(prelevement, topic) {
      return db.transaction(async (tx) => {
        const [versement] = await tx
          .select({
            id: versementProgramme.id,
            utilisateurId: versementProgramme.utilisateurId,
            scpiId: versementProgramme.scpiId,
            scpiNom: versementProgramme.scpiNom,
            intervalleMois: versementProgramme.intervalleMois,
            premierPrelevementLe: versementProgramme.premierPrelevementLe,
            prochaineEcheanceLe: versementProgramme.prochaineEcheanceLe,
          })
          .from(versementProgramme)
          .where(eq(versementProgramme.id, prelevement.idVersement))
          .for('update');
        if (!versement) return 'versement_inconnu';

        // Règle C3 : un idMessage déjà traité n'a aucun effet (avant le contrôle de la
        // référence : le doublon d'un prélèvement effectué la trouve déjà attribuée)
        const [dejaTraite] = await tx
          .select({ idMessage: messageRecu.idMessage })
          .from(messageRecu)
          .where(eq(messageRecu.idMessage, prelevement.idMessage));
        if (dejaTraite) return 'doublon';
        if (prelevement.resultat === 'EFFECTUE') {
          const [dejaPrise] = await tx
            .select({ id: dossierInvestissement.id })
            .from(dossierInvestissement)
            .where(eq(dossierInvestissement.referencePrelevement, prelevement.reference));
          if (dejaPrise) return 'reference_deja_utilisee';
        }

        const nouveau = await tx
          .insert(messageRecu)
          .values({ idMessage: prelevement.idMessage, topic })
          .onConflictDoNothing()
          .returning({ idMessage: messageRecu.idMessage });
        if (nouveau.length === 0) return 'doublon';

        const commun = {
          prochaineEcheanceLe: echeanceSuivante(
            versement.premierPrelevementLe,
            versement.intervalleMois,
            versement.prochaineEcheanceLe,
          ),
          dernierPrelevementLe: prelevement.datePrelevement,
          modifieLe: sql`now()`,
        };

        if (prelevement.resultat === 'REJETE') {
          await tx
            .update(versementProgramme)
            .set({
              ...commun,
              dernierPrelevementResultat: 'rejete',
              dernierPrelevementMotif: prelevement.motif,
            })
            .where(eq(versementProgramme.id, versement.id));
          return 'rejete';
        }

        await tx.insert(dossierInvestissement).values({
          utilisateurId: versement.utilisateurId,
          scpiId: versement.scpiId,
          scpiNom: versement.scpiNom,
          nombreParts: prelevement.nombreParts,
          prixPart: prelevement.prixPart,
          montant: prelevement.montant,
          type: 'pleine_propriete',
          mode: 'programme',
          statut: 'investissement_actif',
          paiementLe: sql`(${prelevement.datePrelevement}::date)::timestamp at time zone 'Europe/Paris'`,
          jouissanceLe: prelevement.dateJouissance,
          referencePrelevement: prelevement.reference,
        });
        await tx
          .update(versementProgramme)
          .set({
            ...commun,
            cumulVerse: sql`${versementProgramme.cumulVerse} + ${prelevement.montant}`,
            dernierPrelevementResultat: 'effectue',
            dernierPrelevementMotif: null,
          })
          .where(eq(versementProgramme.id, versement.id));
        return 'effectue';
      });
    },
  };
}

// US-18 (SCPI-266) : revenus versés par la SCPI pour un placement, en une transaction
// (dossier verrouillé : deux versements du même placement ne se croisent pas)
export function depotDistribution(db: Db): DepotDistribution {
  return {
    async enregistrer(distribution, topic) {
      return db.transaction(async (tx) => {
        const [dossier] = await tx
          .select({
            id: dossierInvestissement.id,
            utilisateurId: dossierInvestissement.utilisateurId,
            scpiId: dossierInvestissement.scpiId,
            scpiNom: dossierInvestissement.scpiNom,
            statut: dossierInvestissement.statut,
            type: dossierInvestissement.type,
            nombreParts: dossierInvestissement.nombreParts,
          })
          .from(dossierInvestissement)
          .where(
            or(
              eq(dossierInvestissement.referenceVirement, distribution.reference),
              eq(dossierInvestissement.referencePrelevement, distribution.reference),
            ),
          )
          .for('update');
        if (!dossier) return 'placement_inconnu';

        // Règle C3 : un idMessage déjà traité n'a aucun effet (avant les autres contrôles :
        // le doublon d'un versement appliqué trouve la période déjà payée)
        const [dejaTraite] = await tx
          .select({ idMessage: messageRecu.idMessage })
          .from(messageRecu)
          .where(eq(messageRecu.idMessage, distribution.idMessage));
        if (dejaTraite) return 'doublon';
        if (dossier.statut !== 'investissement_actif') return 'statut_incompatible';
        if (dossier.type === 'nue_propriete') return 'nue_propriete';
        if (dossier.nombreParts !== distribution.nombreParts) return 'parts_differentes';
        const [dejaVerse] = await tx
          .select({ id: revenuRecu.id })
          .from(revenuRecu)
          .where(
            // Périodes qui se recoupent (mois AAAA-MM comparés comme du texte) : un mois
            // n'est payé qu'une fois
            and(
              eq(revenuRecu.dossierId, dossier.id),
              lte(revenuRecu.periodeDebut, distribution.periodeFin),
              gte(revenuRecu.periodeFin, distribution.periodeDebut),
            ),
          );
        if (dejaVerse) return 'periode_deja_versee';

        const nouveau = await tx
          .insert(messageRecu)
          .values({ idMessage: distribution.idMessage, topic })
          .onConflictDoNothing()
          .returning({ idMessage: messageRecu.idMessage });
        if (nouveau.length === 0) return 'doublon';

        await tx.insert(revenuRecu).values({
          dossierId: dossier.id,
          utilisateurId: dossier.utilisateurId,
          scpiId: dossier.scpiId,
          scpiNom: dossier.scpiNom,
          referencePaiement: distribution.reference,
          periodeDebut: distribution.periodeDebut,
          periodeFin: distribution.periodeFin,
          montantParPart: distribution.montantParPart,
          nombreParts: distribution.nombreParts,
          moisEnJouissance: distribution.moisEnJouissance,
          montant: distribution.montant,
          verseLe: distribution.dateVersement,
          idMessage: distribution.idMessage,
        });
        return 'verse';
      });
    },
  };
}

// US-18 : revenus reçus de l'investisseur connecté (bloc « Revenus reçus » du portefeuille)
export function depotRevenusRecus(db: Db): DepotRevenusRecus {
  return {
    async revenus(utilisateurId) {
      const { rows } = await db.execute<LigneRevenu>(sql`
        select r.id::float8 as id,
               r.scpi_nom as "scpiNom",
               r.dossier_id::float8 as "dossierId",
               d.demande_le as "dossierDemandeLe",
               r.periode_debut as "periodeDebut",
               r.periode_fin as "periodeFin",
               r.nombre_parts as "nombreParts",
               r.montant::float8 as montant,
               r.verse_le::text as "verseLe"
        from revenu_recu r
        join dossier_investissement d on d.id = r.dossier_id
        where r.utilisateur_id = ${utilisateurId}`);
      // db.execute renvoie les horodatages en texte
      return rows.map((r) => ({ ...r, dossierDemandeLe: new Date(r.dossierDemandeLe) }));
    },
  };
}

// Outil de test (dev) : remise à zéro des demandes d'investissement. Comptes, KYC,
// catalogue et paramètres ne sont pas touchés. US-17 : les versements programmés partent
// aussi, en premier (ils peuvent pointer vers le dossier de l'investissement initial).
export function depotDonneesTest(db: Db): DepotDonneesTest {
  return {
    // US-18 : dates du dossier, en jour de Paris, pour antidater sa date de dépôt
    async datesDossier(id) {
      const { rows } = await db.execute<{
        demandeLe: Date;
        accuseReceptionLe: string | null;
        paiementLe: string | null;
      }>(sql`
        select demande_le as "demandeLe",
               to_char(accuse_reception_le at time zone 'Europe/Paris', 'YYYY-MM-DD')
                 as "accuseReceptionLe",
               to_char(paiement_le at time zone 'Europe/Paris', 'YYYY-MM-DD') as "paiementLe"
        from dossier_investissement where id = ${id}`);
      const ligne = rows[0];
      return ligne ? { ...ligne, demandeLe: new Date(ligne.demandeLe) } : null;
    },
    async changerDateDepot(id, jour) {
      const [ligne] = await db
        .update(dossierInvestissement)
        .set({
          demandeLe: sql`(${jour}::date + time '10:00') at time zone 'Europe/Paris'`,
          modifieLe: sql`now()`,
        })
        .where(eq(dossierInvestissement.id, id))
        .returning({ demandeLe: dossierInvestissement.demandeLe });
      return ligne.demandeLe;
    },
    async viderDemandes() {
      return db.transaction(async (tx) => {
        // US-18 : les revenus reçus d'abord (ils pointent vers les dossiers)
        const revenus = await tx.delete(revenuRecu).returning({ id: revenuRecu.id });
        await tx.delete(versementProgramme);
        const dossiers = await tx
          .delete(dossierInvestissement)
          .returning({ id: dossierInvestissement.id });
        const messages = await tx
          .delete(messageRecu)
          .returning({ idMessage: messageRecu.idMessage });
        return {
          dossiers: dossiers.length,
          messagesTraites: messages.length,
          revenus: revenus.length,
        };
      });
    },
  };
}

// US-17 (SCPI-265) : versements programmés. SCPI du catalogue avec leur prix de part (année
// la plus récente), leur minimum, l'indicateur « versement programmé » et la détention de
// l'investisseur (au moins un dossier « Paiement reçu, investissement actif » sur la SCPI).
const SCPI_VERSEMENT = (utilisateurId: string) => sql`
  select c.id,
         c.nom,
         (select p.prix::float8 from scpi_prix_part p
           where p.scpi_id = c.id order by p.annee desc limit 1) as "prixPart",
         c.minimum_souscription::float8 as minimum,
         coalesce(c.versement_programme, false) as "versementProgramme",
         exists (select 1 from dossier_investissement d
                  where d.utilisateur_id = ${utilisateurId}
                    and d.scpi_id = c.id
                    and d.statut = 'investissement_actif') as "detientDesParts"
  from scpi_catalog c`;

export function depotVersements(db: Db): DepotVersements {
  const demandes = depotDemandes(db);
  return {
    kycComplet: (utilisateurId) => demandes.kycComplet(utilisateurId),
    profilValide: (utilisateurId) => demandes.profilValide(utilisateurId),
    async scpis(utilisateurId) {
      const { rows } = await db.execute<ScpiVersement>(
        sql`${SCPI_VERSEMENT(utilisateurId)} order by c.nom, c.id`,
      );
      return rows;
    },
    async scpi(utilisateurId, scpiId) {
      const { rows } = await db.execute<ScpiVersement>(
        sql`${SCPI_VERSEMENT(utilisateurId)} where c.id = ${scpiId}`,
      );
      return rows[0] ?? null;
    },
    async creer(versement, initial) {
      return db.transaction(async (tx) => {
        let dossierInitial: { id: number; demandeLe: Date } | null = null;
        if (initial) {
          // Investissement initial : dossier ponctuel en pleine propriété (parcours E9)
          [dossierInitial] = await tx
            .insert(dossierInvestissement)
            .values({
              utilisateurId: versement.utilisateurId,
              scpiId: versement.scpiId,
              scpiNom: versement.scpiNom,
              nombreParts: initial.nombreParts,
              prixPart: versement.prixPart,
              montant: initial.montant,
              type: 'pleine_propriete',
            })
            .returning({
              id: dossierInvestissement.id,
              demandeLe: dossierInvestissement.demandeLe,
            });
        }
        const [ligne] = await tx
          .insert(versementProgramme)
          .values({
            ...versement,
            dossierInitialId: dossierInitial?.id ?? null,
            prochaineEcheanceLe: versement.premierPrelevementLe,
            mandatAccepteLe: sql`now()`,
          })
          .returning({ id: versementProgramme.id });
        return { id: ligne.id, dossierInitial };
      });
    },
  };
}

// US-17, règle 13 : mandats à transmettre à la SCPI partenaire (comme depotTransmission)
const MANDAT_A_TRANSMETTRE = sql`v.transmis_le is null`;

type LigneMandat = Omit<VersementATransmettre, 'email' | 'reponsesKyc' | 'dossierInitial'> & {
  utilisateurId: string;
  dossierInitialId: number | null;
  dossierInitialLe: string | null;
};

export function depotTransmissionVersements(db: Db): DepotTransmissionVersements {
  return {
    async transmettreProchain(publier) {
      return db.transaction(async (tx) => {
        const { rows } = await tx.execute<LigneMandat>(sql`
          select v.id::float8 as id,
                 v.id_message as "idMessage",
                 c.code as "codeScpi",
                 v.scpi_nom as "scpiNom",
                 c.delai_jouissance as "delaiJouissance",
                 v.parcours,
                 v.dossier_initial_id::float8 as "dossierInitialId",
                 d.demande_le as "dossierInitialLe",
                 v.nombre_parts as "nombreParts",
                 v.prix_part::float8 as "prixPart",
                 v.montant::float8 as montant,
                 v.intervalle_mois as "intervalleMois",
                 v.premier_prelevement_le::text as "premierPrelevementLe",
                 v.iban,
                 v.mandat_accepte_le as "mandatAccepteLe",
                 v.utilisateur_id as "utilisateurId"
          from versement_programme v
          join scpi_catalog c on c.id = v.scpi_id
          left join dossier_investissement d on d.id = v.dossier_initial_id
          where ${MANDAT_A_TRANSMETTRE} and c.code is not null
          order by v.cree_le, v.id
          limit 1
          for update of v skip locked`);
        const ligne = rows[0];
        if (!ligne) return false;
        const { utilisateurId, dossierInitialId, dossierInitialLe, ...versement } = ligne;

        const [compte] = await tx
          .select({ email: authUser.email })
          .from(authUser)
          .where(eq(authUser.id, utilisateurId));
        const [formulaire] = await tx
          .select({ reponses: kyc.reponses })
          .from(kyc)
          .where(eq(kyc.utilisateurId, utilisateurId));

        await publier({
          ...versement,
          mandatAccepteLe: new Date(versement.mandatAccepteLe),
          dossierInitial:
            dossierInitialId !== null && dossierInitialLe !== null
              ? { id: dossierInitialId, demandeLe: new Date(dossierInitialLe) }
              : null,
          email: compte?.email ?? '',
          reponsesKyc: formulaire?.reponses ?? {},
        });
        await tx
          .update(versementProgramme)
          .set({ transmisLe: sql`clock_timestamp()` })
          .where(eq(versementProgramme.id, versement.id));
        return true;
      });
    },
    async enAttenteSansCode() {
      const { rows } = await db.execute<{ n: number }>(sql`
        select count(*)::int as n
        from versement_programme v
        left join scpi_catalog c on c.id = v.scpi_id
        where ${MANDAT_A_TRANSMETTRE} and c.code is null`);
      return rows[0]?.n ?? 0;
    },
  };
}

// Simulations enregistrées de l'investisseur (écran « Mes simulations ») : chaque requête
// est limitée aux simulations de l'investisseur connecté
const COLONNES_SIMULATION = {
  id: simulationEnregistree.id,
  nom: simulationEnregistree.nom,
  note: simulationEnregistree.note,
  lignes: simulationEnregistree.lignes,
  montant: simulationEnregistree.montant,
  revenusNetsAn: simulationEnregistree.revenusNetsAn,
  duree: simulationEnregistree.duree,
  creeLe: simulationEnregistree.creeLe,
  modifieLe: simulationEnregistree.modifieLe,
};

type LigneSimulationLue = Omit<SimulationEnregistree, 'creeLe' | 'modifieLe'> & {
  creeLe: Date;
  modifieLe: Date;
};

const enSimulation = (ligne: LigneSimulationLue): SimulationEnregistree => ({
  ...ligne,
  creeLe: ligne.creeLe.toISOString(),
  modifieLe: ligne.modifieLe.toISOString(),
});

const enSimulationOuNull = (ligne: LigneSimulationLue | undefined) =>
  ligne ? enSimulation(ligne) : null;

export function depotMesSimulations(db: Db): DepotMesSimulations {
  const sienne = (utilisateurId: string, id: number) =>
    and(eq(simulationEnregistree.id, id), eq(simulationEnregistree.utilisateurId, utilisateurId));
  const modifier = async (
    utilisateurId: string,
    id: number,
    valeurs: Partial<typeof simulationEnregistree.$inferInsert>,
  ) => {
    const [ligne] = await db
      .update(simulationEnregistree)
      .set({ ...valeurs, modifieLe: sql`now()` })
      .where(sienne(utilisateurId, id))
      .returning(COLONNES_SIMULATION);
    return enSimulationOuNull(ligne);
  };
  return {
    async lister(utilisateurId) {
      const lignes = await db
        .select(COLONNES_SIMULATION)
        .from(simulationEnregistree)
        .where(eq(simulationEnregistree.utilisateurId, utilisateurId))
        .orderBy(desc(simulationEnregistree.creeLe), desc(simulationEnregistree.id));
      return lignes.map(enSimulation);
    },
    async lire(utilisateurId, id) {
      const [ligne] = await db
        .select(COLONNES_SIMULATION)
        .from(simulationEnregistree)
        .where(sienne(utilisateurId, id));
      return enSimulationOuNull(ligne);
    },
    async creer(utilisateurId, saisie) {
      const [ligne] = await db
        .insert(simulationEnregistree)
        .values({ utilisateurId, ...saisie })
        .returning(COLONNES_SIMULATION);
      return enSimulation(ligne);
    },
    remplacer: (utilisateurId, id, saisie) => modifier(utilisateurId, id, saisie),
    renommer: (utilisateurId, id, nom) => modifier(utilisateurId, id, { nom }),
    async supprimer(utilisateurId, id) {
      const supprimees = await db
        .delete(simulationEnregistree)
        .where(sienne(utilisateurId, id))
        .returning({ id: simulationEnregistree.id });
      return supprimees.length > 0;
    },
  };
}
