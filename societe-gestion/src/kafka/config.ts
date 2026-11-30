// Kafka partagé de la plateforme (helm.yaml, envList de societe-gestion) :
//   KAFKA_BOOTSTRAP_SERVERS  adresse(s) du cluster, séparées par des virgules (dev seulement)
//   KAFKA_TOPIC_DOSSIER      topic des dossiers publiés par SCPI Invest (US-12, contrat C3)
//   KAFKA_TOPIC_ACCUSE_RECEPTION  topic des accusés de réception envoyés par la SCPI (US-13)
//   KAFKA_TOPIC_DECISION     topic des décisions envoyées par la SCPI (US-14)
//   KAFKA_TOPIC_VIREMENT     topic des virements émis par la banque de l'investisseur
//                            (banque-investisseur, US-15), lu par la SCPI
//   KAFKA_TOPIC_PAIEMENT     topic des paiements reçus, envoyés par la SCPI (US-15)
// Variable absente ou vide (poste sans Kafka, qualif...) : lecture et envoi désactivés,
// le backend démarre quand même.
export const TOPIC_DOSSIER = 'scpi.souscription.dossier.v1';
export const TOPIC_ACCUSE_RECEPTION = 'scpi.souscription.accuse-reception.v1';
export const TOPIC_DECISION = 'scpi.souscription.decision.v1';
export const TOPIC_VIREMENT = 'banque.virement.v1';
export const TOPIC_PAIEMENT = 'scpi.souscription.paiement.v1';
// Groupe de lecture propre à la société de gestion : ne gêne aucun autre lecteur du topic
export const GROUPE = 'societe-gestion';

export type KafkaConfig = {
  brokers: string[];
  topic: string;
  groupe: string;
  topicAccuse: string;
  topicDecision: string;
  topicVirement: string;
  topicPaiement: string;
};

export function kafkaConfig(env: NodeJS.ProcessEnv = process.env): KafkaConfig | null {
  const brokers = (env.KAFKA_BOOTSTRAP_SERVERS ?? '')
    .split(',')
    .map((adresse) => adresse.trim())
    .filter(Boolean);
  if (brokers.length === 0) return null;
  return {
    brokers,
    topic: env.KAFKA_TOPIC_DOSSIER || TOPIC_DOSSIER,
    groupe: GROUPE,
    topicAccuse: env.KAFKA_TOPIC_ACCUSE_RECEPTION || TOPIC_ACCUSE_RECEPTION,
    topicDecision: env.KAFKA_TOPIC_DECISION || TOPIC_DECISION,
    topicVirement: env.KAFKA_TOPIC_VIREMENT || TOPIC_VIREMENT,
    topicPaiement: env.KAFKA_TOPIC_PAIEMENT || TOPIC_PAIEMENT,
  };
}
