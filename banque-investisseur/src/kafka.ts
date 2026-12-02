import { jsonSerializer, Producer, stringSerializer } from '@platformatic/kafka';

// Kafka partagé de la plateforme (helm.yaml, envList de banque-investisseur) :
//   KAFKA_BOOTSTRAP_SERVERS  adresse(s) du cluster, séparées par des virgules (dev seulement)
//   KAFKA_TOPIC_VIREMENT     topic des virements émis, lu par la SCPI (societe-gestion)
//   KAFKA_TOPIC_MOUVEMENT    topic des mouvements sur le compte (prélèvements, revenus),
//                            publiés par la SCPI et lus par la banque (US-18)
// Variable absente ou vide (poste sans Kafka, qualif...) : envoi désactivé (503), le
// backend démarre quand même.
export const TOPIC_VIREMENT = 'banque.virement.v1';
export const TOPIC_MOUVEMENT = 'banque.mouvement.v1';
// Groupe de lecture propre à la banque : ne gêne aucun autre lecteur du topic
export const GROUPE = 'banque-investisseur';

export type KafkaConfig = {
  brokers: string[];
  topicVirement: string;
  topicMouvement: string;
  groupe: string;
};

export function kafkaConfig(env: NodeJS.ProcessEnv = process.env): KafkaConfig | null {
  const brokers = (env.KAFKA_BOOTSTRAP_SERVERS ?? '')
    .split(',')
    .map((adresse) => adresse.trim())
    .filter(Boolean);
  if (brokers.length === 0) return null;
  return {
    brokers,
    topicVirement: env.KAFKA_TOPIC_VIREMENT || TOPIC_VIREMENT,
    topicMouvement: env.KAFKA_TOPIC_MOUVEMENT || TOPIC_MOUVEMENT,
    groupe: GROUPE,
  };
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
