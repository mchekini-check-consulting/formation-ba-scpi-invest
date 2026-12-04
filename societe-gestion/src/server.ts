import { sql } from 'drizzle-orm';
import { createApp } from './app.js';
import {
  depotAccuses,
  depotDecisions,
  depotPrelevements,
  depotRevenus,
  depotVirements,
} from './db/depots.js';
import { createDb, createPool } from './db/index.js';
import { creerEnvoiAccuses, producteurKafka } from './kafka/accuses.js';
import { creerBoite } from './kafka/boite.js';
import { kafkaConfig } from './kafka/config.js';
import { creerEnvoiDecisions } from './kafka/decisions.js';
import { ecouterKafka } from './kafka/ecoute.js';
import { creerEnvoiPrelevements } from './kafka/prelevements.js';
import { creerRegistre } from './kafka/registre.js';
import { creerVersementRevenus } from './kafka/revenus.js';
import { routesBoite } from './kafka/routes.js';
import { creerReceptionVirements } from './kafka/virements.js';
import { purgerKafka } from './kafka/purge.js';
import { creerRemiseAZero } from './remise-a-zero.js';
import { logger } from './logging/logger.js';
import { migrate } from './migrate.js';

// Migrations au démarrage, puis écoute sur PORT : 8081 en local,
// 8080 dans l'image (Dockerfile ; helm.yaml : containerPort)
const pool = createPool();
await migrate(pool);
const db = createDb(pool);

const config = kafkaConfig();
const producteur = producteurKafka(config);
const boite = creerBoite();

// US-13 : envoi des accusés de réception à SCPI Invest (bouton de l'écran de test)
// AN-46 : accusés gardés en base, la décision n'est possible qu'après l'accusé
const depotDesAccuses = depotAccuses(db);
const accuses = creerEnvoiAccuses(
  producteur?.publier ?? null,
  config?.topicAccuse ?? '',
  depotDesAccuses,
);
// US-14 : envoi des décisions (acceptée, refusée) à SCPI Invest, gardées en base ; US-15 :
// l'acceptation fixe la référence de virement, à partir du dossier reçu dans la boîte
const depotDesDecisions = depotDecisions(db);
const decisions = creerEnvoiDecisions(
  producteur?.publier ?? null,
  config?.topicDecision ?? '',
  depotDesDecisions,
  (idDossier) => boite.dossier(idDossier),
  depotDesAccuses,
);
// US-15 : virements reçus de la banque de l'investisseur, rapprochés ; paiement envoyé à
// SCPI Invest
const depotDesVirements = depotVirements(db);
const virements = creerReceptionVirements(
  producteur?.publier ?? null,
  config?.topicPaiement ?? '',
  depotDesVirements,
  depotDesDecisions,
);
// US-18 : mandats de versement programmé reçus (US-17), en mémoire comme les dossiers ;
// prélèvements envoyés à SCPI Invest, et débit signalé à la banque de l'investisseur
const mandats = creerBoite();
const depotDesPrelevements = depotPrelevements(db);
const prelevements = creerEnvoiPrelevements(
  producteur?.publier ?? null,
  { prelevement: config?.topicPrelevement ?? '', mouvement: config?.topicMouvement ?? '' },
  depotDesPrelevements,
  (idVersement) => mandats.mandat(idVersement),
);
// US-18 : revenus versés aux placements de la SCPI (dossiers payés, prélèvements effectués)
const depotDesRevenus = depotRevenus(db);
const revenus = creerVersementRevenus(
  producteur?.publier ?? null,
  { distribution: config?.topicDistribution ?? '', mouvement: config?.topicMouvement ?? '' },
  depotDesRevenus,
  creerRegistre(
    depotDesVirements,
    depotDesPrelevements,
    (idDossier) => boite.detail(idDossier),
    (idVersement) => mandats.mandat(idVersement),
  ),
);
// Outil de test : remise à zéro des données de test (base, boîte, messages Kafka)
const remise = creerRemiseAZero({
  accuses: depotDesAccuses,
  decisions: depotDesDecisions,
  virements: depotDesVirements,
  prelevements: depotDesPrelevements,
  revenus: depotDesRevenus,
  boite,
  mandats,
  purger: config ? () => purgerKafka(config) : null,
});

// SCPI partenaire simulée : lecture du topic des dossiers (US-12) depuis le début, en
// mémoire, pour l'écran de test « Boîte de réception de la SCPI », des virements (US-15) et
// des mandats (US-18)
const ecoute = ecouterKafka(
  boite,
  config,
  undefined,
  undefined,
  undefined,
  (valeur, position) => virements.recevoir(valeur, position),
  mandats,
);

// Arrêt (redéploiement, redémarrage en dev) : le lecteur quitte proprement son groupe
// Kafka, pour que le suivant démarre sans attendre ; arrêt forcé au bout de 5 s
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(0), 5000).unref();
    void Promise.allSettled([ecoute.arreter(), producteur?.fermer()]).finally(() =>
      process.exit(0),
    );
  });
}

const port = Number(process.env.PORT ?? 8081);
createApp(() => db.execute(sql`select 1`), logger, [
  routesBoite(boite, ecoute, accuses, decisions, virements, remise, {
    mandats,
    prelevements,
    revenus,
  }),
]).listen(port, () => logger.info({ port }, 'backend démarré'));
