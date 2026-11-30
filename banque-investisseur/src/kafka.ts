import { jsonSerializer, Producer, stringSerializer } from '@platformatic/kafka';

// Kafka partagé de la plateforme (helm.yaml, envList de banque-investisseur) :
//   KAFKA_BOOTSTRAP_SERVERS  adresse(s) du cluster, séparées par des virgules (dev seulement)
//   KAFKA_TOPIC_VIREMENT     topic des virements émis, lu par la SCPI (societe-gestion)
// Variable absente ou vide (poste sans Kafka, qualif...) : envoi désactivé (503), le
// backend démarre quand même.
export const TOPIC_VIREMENT = 'banque.virement.v1';

export type KafkaConfig = { brokers: string[]; topicVirement: string };

export function kafkaConfig(env: NodeJS.ProcessEnv = process.env): KafkaConfig | null {
  const brokers = (env.KAFKA_BOOTSTRAP_SERVERS ?? '')
    .split(',')
    .map((adresse) => adresse.trim())
    .filter(Boolean);
  if (brokers.length === 0) return null;
  return { brokers, topicVirement: env.KAFKA_TOPIC_VIREMENT || TOPIC_VIREMENT };
}

export type Publier = (topic: string, cle: string, message: object) => Promise<unknown>;

// Producteur Kafka réel ; null sans configuration
export function producteurKafka(config: KafkaConfig | null) {
  if (!config) return null;
  const producteur = new Producer<string, object, string, string>({
    clientId: 'banque-investisseur',
    bootstrapBrokers: config.brokers,
    autocreateTopics: true,
    idempotent: true,
    serializers: { key: stringSerializer, value: jsonSerializer },
  });
  const publier: Publier = (topic, cle, message) =>
    producteur.send({ messages: [{ topic, key: cle, value: message }] });
  return { publier, fermer: () => producteur.close() };
}
