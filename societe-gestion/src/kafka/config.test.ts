import { describe, expect, it } from 'vitest';
import {
  GROUPE,
  kafkaConfig,
  TOPIC_ACCUSE_RECEPTION,
  TOPIC_DECISION,
  TOPIC_DOSSIER,
} from './config.js';

describe('configuration Kafka de la société de gestion', () => {
  it('sans KAFKA_BOOTSTRAP_SERVERS : désactivée', () => {
    expect(kafkaConfig({})).toBeNull();
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: ' , ' })).toBeNull();
  });

  it('adresses, topic des dossiers par défaut, groupe propre', () => {
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: 'a:9092, b:9092' })).toEqual({
      brokers: ['a:9092', 'b:9092'],
      topic: TOPIC_DOSSIER,
      groupe: GROUPE,
      topicAccuse: TOPIC_ACCUSE_RECEPTION,
      topicDecision: 'scpi.souscription.decision.v1',
      topicVirement: 'banque.virement.v1',
      topicPaiement: 'scpi.souscription.paiement.v1',
      topicMandat: 'scpi.versement-programme.mandat.v1',
      topicPrelevement: 'scpi.versement-programme.prelevement.v1',
      topicDistribution: 'scpi.revenus.distribution.v1',
      topicMouvement: 'banque.mouvement.v1',
    });
    expect(TOPIC_DECISION).toBe('scpi.souscription.decision.v1');
    expect(
      kafkaConfig({
        KAFKA_BOOTSTRAP_SERVERS: 'a:9092',
        KAFKA_TOPIC_DOSSIER: 't',
        KAFKA_TOPIC_ACCUSE_RECEPTION: 'a',
        KAFKA_TOPIC_DECISION: 'd',
        KAFKA_TOPIC_VIREMENT: 'v',
        KAFKA_TOPIC_PAIEMENT: 'p',
        KAFKA_TOPIC_MANDAT: 'm',
        KAFKA_TOPIC_PRELEVEMENT: 'r',
        KAFKA_TOPIC_DISTRIBUTION: 'x',
        KAFKA_TOPIC_MOUVEMENT: 'b',
      }),
    ).toMatchObject({
      topic: 't',
      topicAccuse: 'a',
      topicDecision: 'd',
      topicVirement: 'v',
      topicPaiement: 'p',
      topicMandat: 'm',
      topicPrelevement: 'r',
      topicDistribution: 'x',
      topicMouvement: 'b',
    });
  });
});
