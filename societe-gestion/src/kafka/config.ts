// Kafka partagé de la plateforme (helm.yaml, envList de societe-gestion) :
//   KAFKA_BOOTSTRAP_SERVERS  adresse(s) du cluster, séparées par des virgules (dev seulement)
//   KAFKA_TOPIC_DOSSIER      topic des dossiers publiés par SCPI Invest (US-12, contrat C3)
//   KAFKA_TOPIC_ACCUSE_RECEPTION  topic des accusés de réception envoyés par la SCPI (US-13)
//   KAFKA_TOPIC_DECISION     topic des décisions envoyées par la SCPI (US-14)
//   KAFKA_TOPIC_VIREMENT     topic des virements émis par la banque de l'investisseur
//                            (banque-investisseur, US-15), lu par la SCPI
//   KAFKA_TOPIC_PAIEMENT     topic des paiements reçus, envoyés par la SCPI (US-15)
//   KAFKA_TOPIC_MANDAT       topic des mandats de versement programmé publiés par SCPI Invest
//                            (US-17), lu par la SCPI
//   KAFKA_TOPIC_PRELEVEMENT  topic des résultats de prélèvement, envoyés par la SCPI (US-18)
//   KAFKA_TOPIC_DISTRIBUTION topic des revenus versés, envoyés par la SCPI (US-18)
//   KAFKA_TOPIC_MOUVEMENT    topic des mouvements sur le compte de l'investisseur
//                            (prélèvements, revenus), lu par banque-investisseur (US-18)
// Variable absente ou vide (poste sans Kafka, qualif...) : lecture et envoi désactivés,
// le backend démarre quand même.
export const TOPIC_DOSSIER = 'scpi.souscription.dossier.v1';
export const TOPIC_ACCUSE_RECEPTION = 'scpi.souscription.accuse-reception.v1';
export const TOPIC_DECISION = 'scpi.souscription.decision.v1';
export const TOPIC_VIREMENT = 'banque.virement.v1';
export const TOPIC_PAIEMENT = 'scpi.souscription.paiement.v1';
export const TOPIC_MANDAT = 'scpi.versement-programme.mandat.v1';
export const TOPIC_PRELEVEMENT = 'scpi.versement-programme.prelevement.v1';
export const TOPIC_DISTRIBUTION = 'scpi.revenus.distribution.v1';
export const TOPIC_MOUVEMENT = 'banque.mouvement.v1';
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
  topicMandat: string;
  topicPrelevement: string;
  topicDistribution: string;
  topicMouvement: string;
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
    topicMandat: env.KAFKA_TOPIC_MANDAT || TOPIC_MANDAT,
    topicPrelevement: env.KAFKA_TOPIC_PRELEVEMENT || TOPIC_PRELEVEMENT,
    topicDistribution: env.KAFKA_TOPIC_DISTRIBUTION || TOPIC_DISTRIBUTION,
    topicMouvement: env.KAFKA_TOPIC_MOUVEMENT || TOPIC_MOUVEMENT,
  };
}
