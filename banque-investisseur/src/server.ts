import { sql } from 'drizzle-orm';
import { createApp } from './app.js';
import { depotMouvements, depotVirements } from './db/depots.js';
import { createDb, createPool } from './db/index.js';
import { kafkaConfig, producteurKafka } from './kafka.js';
import { logger } from './logging/logger.js';
import { migrate } from './migrate.js';
import { ecouterMouvements } from './mouvements/ecoute.js';
import { routesMouvements } from './mouvements/routes.js';
import { creerServiceMouvements } from './mouvements/service.js';
import { routesVirements } from './virements/routes.js';
import { creerServiceVirements } from './virements/service.js';

// Migrations au démarrage, puis écoute sur PORT : 8082 en local,
// 8080 dans l'image (Dockerfile ; helm.yaml : containerPort)
const pool = createPool();
await migrate(pool);
const db = createDb(pool);

// US-15 : virements de l'investisseur, publiés sur Kafka pour la SCPI (désactivé sans Kafka)
const config = kafkaConfig();
const producteur = producteurKafka(config);
if (!producteur) logger.warn('envoi Kafka désactivé : KAFKA_BOOTSTRAP_SERVERS absente');
const virements = creerServiceVirements(
  producteur?.publier ?? null,
  config?.topicVirement ?? '',
  depotVirements(db),
);

// US-18 : prélèvements et revenus reçus sur le compte, publiés par la SCPI simulée, lus
// depuis le début à chaque démarrage (désactivé sans Kafka)
const mouvements = creerServiceMouvements(depotMouvements(db));
const ecoute = ecouterMouvements((valeur) => mouvements.recevoir(valeur), config);

// Arrêt (redéploiement) : lecteur et producteur fermés proprement ; arrêt forcé au bout de 5 s
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(0), 5000).unref();
    void Promise.allSettled([ecoute.arreter(), producteur?.fermer()]).finally(() =>
      process.exit(0),
    );
  });
}

const port = Number(process.env.PORT ?? 8082);
createApp(() => db.execute(sql`select 1`), logger, [
  // Remise à zéro des données de test : virements émis et mouvements reçus (US-18)
  routesVirements(virements, async () => ({ mouvements: await mouvements.vider() })),
  routesMouvements(mouvements),
]).listen(port, () => logger.info({ port }, 'backend démarré'));
