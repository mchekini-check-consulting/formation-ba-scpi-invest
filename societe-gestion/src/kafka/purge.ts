import { Admin } from '@platformatic/kafka';
import type { KafkaConfig } from './config.js';

// Remise à zéro des données de test (dev) : efface les messages des topics du parcours de
// souscription (dossiers, accusés, décisions, virements, paiements, et les topics d'erreur
// .dlq de ceux que SCPI Invest lit). Les topics restent en place, vides : Kafka avance leur
// début jusqu'au dernier message (deleteRecords). Seuls ces topics sont touchés : les autres
// projets du Kafka partagé ne le sont pas.

// Fonctions d'administration utilisées (bibliothèque @platformatic/kafka), injectables
// pour les tests
type Positions = {
  name: string;
  partitions: { partitionIndex: number; offset: bigint }[];
}[];
export type AdminKafka = {
  listTopics(): Promise<string[]>;
  metadata(options: {
    topics: string[];
  }): Promise<{ topics: Map<string, { partitionsCount: number }> }>;
  listOffsets(options: {
    topics: { name: string; partitions: { partitionIndex: number; timestamp: bigint }[] }[];
  }): Promise<Positions>;
  deleteRecords(options: {
    topics: { name: string; partitions: { partition: number; offset: bigint }[] }[];
  }): Promise<unknown>;
  close(): Promise<void>;
};

// Positions demandées à Kafka : premier message encore présent, après le dernier message
const PREMIER = -2n;
const APRES_LE_DERNIER = -1n;

// US-18 : aussi les versements programmés (mandats, prélèvements), les revenus versés et
// les mouvements envoyés à la banque
export function topicsDeLaSouscription(config: KafkaConfig): string[] {
  const lus = [
    config.topicAccuse,
    config.topicDecision,
    config.topicPaiement,
    config.topicPrelevement,
    config.topicDistribution,
  ];
  return [
    config.topic,
    ...lus,
    config.topicVirement,
    config.topicMandat,
    config.topicMouvement,
    ...lus.map((t) => `${t}.dlq`),
  ];
}

function adminPlatformatic(config: KafkaConfig): AdminKafka {
  return new Admin({
    clientId: 'societe-gestion-remise-a-zero',
    bootstrapBrokers: config.brokers,
  }) as unknown as AdminKafka;
}

// Nombre de messages effacés par topic (0 pour un topic déjà vide ; topic absent : ignoré)
export async function purgerKafka(
  config: KafkaConfig,
  creerAdmin: (config: KafkaConfig) => AdminKafka = adminPlatformatic,
): Promise<Record<string, number>> {
  const admin = creerAdmin(config);
  try {
    const presents = new Set(await admin.listTopics());
    const topics = topicsDeLaSouscription(config).filter((t) => presents.has(t));
    if (topics.length === 0) return {};
    const { topics: details } = await admin.metadata({ topics });
    const positions = (timestamp: bigint) =>
      admin.listOffsets({
        topics: topics.map((name) => ({
          name,
          partitions: Array.from(
            { length: details.get(name)?.partitionsCount ?? 1 },
            (_, partitionIndex) => ({ partitionIndex, timestamp }),
          ),
        })),
      });
    const debuts = await positions(PREMIER);
    const fins = await positions(APRES_LE_DERNIER);

    const effaces: Record<string, number> = {};
    const aEffacer = [];
    for (const { name, partitions } of fins) {
      const debut = debuts.find((t) => t.name === name)?.partitions ?? [];
      const pleines = partitions.filter((p) => {
        const premier = debut.find((d) => d.partitionIndex === p.partitionIndex)?.offset ?? 0n;
        effaces[name] = (effaces[name] ?? 0) + Number(p.offset - premier);
        return p.offset > premier;
      });
      if (pleines.length > 0) {
        aEffacer.push({
          name,
          partitions: pleines.map((p) => ({ partition: p.partitionIndex, offset: p.offset })),
        });
      }
    }
    if (aEffacer.length > 0) await admin.deleteRecords({ topics: aEffacer });
    return effaces;
  } finally {
    await admin.close();
  }
}
