import { sql } from 'drizzle-orm';
import { toNodeHandler } from 'better-auth/node';
import type { RequestHandler } from 'express';
import { routesAdresses } from './adresses/routes.js';
import { creerAdressesService } from './adresses/service.js';
import { createApp } from './app.js';
import { creerAuth, fournisseurBetterAuth } from './auth/better-auth.js';
import { routesCatalogue } from './catalogue/routes.js';
import { creerCatalogueService } from './catalogue/service.js';
import { routesComparaison } from './comparaison/routes.js';
import { creerComparaisonService } from './comparaison/service.js';
import { routesComptes } from './comptes/routes.js';
import { routesDemandes } from './demandes/routes.js';
import { creerDemandesService } from './demandes/service.js';
import { routesFiche } from './fiche/routes.js';
import { creerFicheService } from './fiche/service.js';
import { creerEstimationService } from './fiscalite/estimation.js';
import { routesEstimationFiscale } from './fiscalite/routes-estimation.js';
import { creerEstimationPortefeuilleService } from './fiscalite/estimation-portefeuille.js';
import { routesEstimationPortefeuille } from './fiscalite/routes-estimation-portefeuille.js';
import { routesFiscalite } from './fiscalite/routes.js';
import { creerFiscaliteService } from './fiscalite/service.js';
import { routesPortefeuille } from './portefeuille/routes.js';
import { routesVersementsPortefeuille } from './portefeuille/routes-versements.js';
import { routesRevenusRecus } from './portefeuille/routes-revenus.js';
import { creerRevenusRecusService } from './portefeuille/revenus-recus.js';
import { creerPortefeuilleService } from './portefeuille/service.js';
import { creerVersementsPortefeuilleService } from './portefeuille/versements.js';
import { routesSimulation } from './simulation/routes.js';
import { creerSimulationService } from './simulation/service.js';
import {
  decrirePlanification,
  demarrerImportNocturne,
  lancerSurUnSeulReplica,
} from './csv/planification.js';
import { creerImportService } from './csv/service.js';
import { s3Client, s3Config, sourceR2, type S3Config } from './csv/source.js';
import type { S3Client } from '@aws-sdk/client-s3';
import { creerCompteService } from './comptes/service.js';
import {
  depotAccuseReception,
  depotDecision,
  depotPaiement,
  depotPrelevement,
  depotDistribution,
  depotRevenusRecus,
  depotDonneesTest,
  depotAcceptationsCgu,
  depotTentativesConnexion,
  depotCatalogue,
  depotComparaison,
  depotDemandes,
  depotTransmission,
  depotTransmissionVersements,
  depotVersements,
  depotMesSimulations,
  depotFiche,
  depotEstimation,
  depotFiscalite,
  depotInformations,
  depotKyc,
  depotOutilsImport,
  depotPieces,
  depotPortefeuille,
  depotProfils,
  depotQuestionnaires,
  depotSimulation,
  depotVersementsPortefeuille,
  secretDesSessions,
} from './db/depots.js';
import { createDb, createPool } from './db/index.js';
import { routesInformations } from './informations/routes.js';
import { creerInformationsService } from './informations/service.js';
import { routesQuestionnaire } from './investisseur/routes.js';
import { creerQuestionnaireService } from './investisseur/service.js';
import { routesPiecesKyc } from './kyc/pieces-routes.js';
import { creerPiecesService } from './kyc/pieces-service.js';
import { routesKyc } from './kyc/routes.js';
import { creerKycService } from './kyc/service.js';
import { stockagePieces } from './kyc/stockage.js';
import { kafkaConfig, topics } from './kafka/config.js';
import { lireKafka } from './kafka/lecteur.js';
import { creerCanalKafka } from './kafka/producteur.js';
import { creerAccuseReceptionService } from './reception/accuse-service.js';
import { creerDecisionService } from './reception/decision-service.js';
import { creerPaiementService } from './reception/paiement-service.js';
import { creerPrelevementService } from './reception/prelevement-service.js';
import { creerDistributionService } from './reception/distribution-service.js';
import { routesDonneesTest } from './outils/donnees-test-routes.js';
import { creerDonneesTestService } from './outils/donnees-test-service.js';
import { routesOutilsKafka } from './outils/kafka-routes.js';
import { creerOutilsKafkaService } from './outils/kafka-service.js';
import { demarrerTransmission } from './transmission/planification.js';
import { creerTransmissionService } from './transmission/service.js';
import { routesVersements } from './versements/routes.js';
import { routesMesSimulations } from './mes-simulations/routes.js';
import { creerMesSimulationsService } from './mes-simulations/service.js';
import { creerVersementsService } from './versements/service.js';
import { creerTransmissionVersementsService } from './versements/transmission.js';
import { logger } from './logging/logger.js';
import { migrate } from './migrate.js';
import { routesOutilsImport } from './outils/routes.js';
import { creerOutilsImportService, stockageCsvR2 } from './outils/service.js';

// Migrations au démarrage, puis écoute sur 8080 (helm.yaml : containerPort)
const pool = createPool();
await migrate(pool);
const db = createDb(pool);

// Authentification : Better-Auth derrière l'interface FournisseurIdentite (src/auth/)
const auth = creerAuth(db, await secretDesSessions(db));
const fournisseur = fournisseurBetterAuth(auth);
const betterAuth: RequestHandler = toNodeHandler(auth);
const comptes = creerCompteService(fournisseur, {
  cgu: depotAcceptationsCgu(db),
  tentatives: depotTentativesConnexion(db),
});
const questionnaires = creerQuestionnaireService(depotQuestionnaires(db), depotProfils(db));
const kyc = creerKycService(depotKyc(db));
// KYC, étape « Coordonnées » : suggestions d'adresses (service national des adresses)
const adresses = creerAdressesService();
// US-08 : liste des SCPI du Catalogue
const catalogue = creerCatalogueService(depotCatalogue(db));
// US-04 : SCPI du comparateur
const comparaison = creerComparaisonService(depotComparaison(db));
// US-08 (SCPI-257) : SCPI de la simulation
const simulation = creerSimulationService(depotSimulation(db));
// US-02 : fiche d'une SCPI
const fiche = creerFicheService(depotFiche(db));
// US-04c : fichiers des pièces dans R2 (dépôt indisponible, 503, sans les variables R2)
const pieces = creerPiecesService(depotKyc(db), depotPieces(db), stockagePieces());
// US-06 : mise à jour des informations personnelles (justificatifs dans R2, comme les pièces)
const informations = creerInformationsService(depotInformations(db), stockagePieces(), fournisseur);
// US-06 (SCPI-255) : informations fiscales du foyer
const fiscalite = creerFiscaliteService(depotFiscalite(db));
// US-07 (SCPI-256) : calcul de l'estimation fiscale, appliqué à la simulation (US-09)
const estimation = creerEstimationService(depotEstimation(db), depotFiscalite(db));
// US-11 (SCPI-259) : demandes d'investissement (dossiers)
const demandes = creerDemandesService(depotDemandes(db));
// US-20 (SCPI-267) : portefeuille, liste des investissements regroupés par SCPI
const portefeuille = creerPortefeuilleService(depotPortefeuille(db));
// US-21 (SCPI-268) : versements programmés affichés dans le portefeuille
const versementsPortefeuille = creerVersementsPortefeuilleService(depotVersementsPortefeuille(db));
// US-18 : revenus réellement versés par les SCPI (bloc « Revenus reçus » du portefeuille)
const revenusRecus = creerRevenusRecusService(depotRevenusRecus(db));
// US-07 (SCPI-256) : estimation fiscale du portefeuille (écran « Mes informations fiscales »)
const estimationPortefeuille = creerEstimationPortefeuilleService(
  depotEstimation(db),
  depotFiscalite(db),
  depotPortefeuille(db),
);

// US-17 (SCPI-265) : versements programmés (et investissement initial en première souscription)
const versements = creerVersementsService(depotVersements(db));
// Simulations enregistrées de l'investisseur (bloc « Mes simulations » de l'écran Simuler)
const mesSimulations = creerMesSimulationsService(depotMesSimulations(db));

// US-07a : import du catalogue au démarrage puis chaque nuit à 2h (désactivé sans les variables R2)
const tacheImport = demarrerImportNocturne(pool, db);

// Outil de test de l'import (dev et poste uniquement, src/outils/environnement.ts) :
// même fichier R2 et même verrou que l'import de nuit ; sans variables R2 : 503
let r2: { config: S3Config; client: S3Client } | null = null;
let r2Absent: string | undefined;
try {
  const config = s3Config();
  r2 = { config, client: s3Client(config) };
} catch (err) {
  r2Absent = err instanceof Error ? err.message : String(err);
}
const outilsImport = creerOutilsImportService({
  depot: depotOutilsImport(db),
  stockage: r2 && stockageCsvR2(r2.client, r2.config),
  stockageAbsent: r2Absent,
  lancer: r2 && ((executer) => lancerSurUnSeulReplica(pool, executer, false)),
  executer: () => creerImportService(db, sourceR2(r2!.client, r2!.config)).executer(),
  planification: () => decrirePlanification(tacheImport),
  pod: process.env.HOSTNAME ?? null,
});

// Canal d'envoi Kafka (src/kafka/) : actif seulement si KAFKA_BOOTSTRAP_SERVERS est
// renseignée (helm.yaml : dev). Connexion au premier envoi. Utilisé par l'US-12.
const kafka = creerCanalKafka();
const outilsKafka = creerOutilsKafkaService({
  canal: kafka,
  topic: topics().test,
  pod: process.env.HOSTNAME ?? null,
});

// US-12 (SCPI-260) : dossiers « Demande envoyée » transmis à la SCPI partenaire toutes les
// 15 secondes (désactivé sans Kafka)
const transmission = creerTransmissionService(depotTransmission(db), kafka, topics().dossier);
// US-17 (SCPI-265) : mandats des versements programmés, au même rythme, après les dossiers
const transmissionVersements = creerTransmissionVersementsService(
  depotTransmissionVersements(db),
  kafka,
  topics().mandat,
);
demarrerTransmission(kafka, async () => {
  await transmission.transmettre();
  await transmissionVersements.transmettre();
});

// Messages de la SCPI partenaire (contrat C3), lus en continu (désactivé sans Kafka) :
// US-13 (SCPI-261) accusé de réception ; US-14 (SCPI-262) décision ; US-15 (SCPI-263)
// paiement reçu ; US-18 (SCPI-266) résultat des prélèvements des versements programmés et
// revenus versés
const accuses = creerAccuseReceptionService(depotAccuseReception(db), kafka);
const decisions = creerDecisionService(depotDecision(db), kafka);
const paiements = creerPaiementService(depotPaiement(db), kafka);
const prelevements = creerPrelevementService(depotPrelevement(db), kafka);
const distributions = creerDistributionService(depotDistribution(db), kafka);
const lecture = lireKafka(
  {
    [topics().accuseReception]: (message) => accuses.traiter(message),
    [topics().decision]: (message) => decisions.traiter(message),
    [topics().paiement]: (message) => paiements.traiter(message),
    [topics().prelevement]: (message) => prelevements.traiter(message),
    [topics().distribution]: (message) => distributions.traiter(message),
  },
  kafkaConfig(),
);

// Arrêt (redéploiement) : le lecteur quitte proprement son groupe Kafka, pour qu'un autre
// réplica reprenne ses partitions sans attendre ; arrêt forcé au bout de 5 s
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(0), 5000).unref();
    void lecture.arreter().finally(() => process.exit(0));
  });
}

const port = Number(process.env.PORT ?? 8080);
createApp(() => db.execute(sql`select 1`), logger, {
  auth: betterAuth,
  routeurs: [
    routesComptes(comptes, fournisseur),
    routesKyc(kyc, fournisseur),
    routesAdresses(adresses, fournisseur),
    routesPiecesKyc(pieces, fournisseur),
    routesQuestionnaire(questionnaires, fournisseur),
    routesInformations(informations, fournisseur),
    routesFiscalite(fiscalite, fournisseur),
    routesEstimationFiscale(estimation, fournisseur),
    routesEstimationPortefeuille(estimationPortefeuille, fournisseur),
    routesDemandes(demandes, fournisseur),
    routesVersements(versements, fournisseur),
    routesPortefeuille(portefeuille, fournisseur),
    routesVersementsPortefeuille(versementsPortefeuille, fournisseur),
    routesRevenusRecus(revenusRecus, fournisseur),
    // Avant le Catalogue : /scpis/comparables et /scpis/simulables ne doivent pas être pris pour une adresse /scpis/<id>
    routesComparaison(comparaison, fournisseur),
    routesSimulation(simulation, fournisseur),
    routesMesSimulations(mesSimulations, fournisseur),
    routesCatalogue(catalogue, fournisseur),
    // US-02 : après le Comparateur et le Catalogue (/scpis/filtres, /scpis/recherche...)
    routesFiche(fiche, fournisseur),
    routesOutilsImport(outilsImport),
    routesOutilsKafka(outilsKafka),
    routesDonneesTest(creerDonneesTestService(depotDonneesTest(db))),
  ],
}).listen(port, () => logger.info({ port }, 'backend démarré'));
