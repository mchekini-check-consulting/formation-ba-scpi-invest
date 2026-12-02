import { describe, expect, it } from 'vitest';
import {
  dlq,
  kafkaConfig,
  TOPIC_ACCUSE_RECEPTION,
  TOPIC_DECISION,
  TOPIC_DOSSIER,
  TOPIC_PAIEMENT,
  TOPIC_TEST,
  topics,
} from './config.js';

describe('configuration Kafka', () => {
  it('sans KAFKA_BOOTSTRAP_SERVERS : désactivé', () => {
    expect(kafkaConfig({})).toBeNull();
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: ' ' })).toBeNull();
  });

  it('une ou plusieurs adresses, espaces retirés', () => {
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: 'kafka:9092' })).toEqual({
      brokers: ['kafka:9092'],
    });
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: 'a:9092, b:9092,' })).toEqual({
      brokers: ['a:9092', 'b:9092'],
    });
  });

  it('topics : valeurs par défaut, remplaçables par les variables', () => {
    expect(topics({})).toEqual({
      test: TOPIC_TEST,
      dossier: TOPIC_DOSSIER,
      accuseReception: TOPIC_ACCUSE_RECEPTION,
      decision: TOPIC_DECISION,
      paiement: TOPIC_PAIEMENT,
      mandat: 'scpi.versement-programme.mandat.v1',
      prelevement: 'scpi.versement-programme.prelevement.v1',
      distribution: 'scpi.revenus.distribution.v1',
    });
    expect(
      topics({
        KAFKA_TOPIC_TEST: 't',
        KAFKA_TOPIC_DOSSIER: 'd',
        KAFKA_TOPIC_ACCUSE_RECEPTION: 'a',
        KAFKA_TOPIC_DECISION: 'x',
        KAFKA_TOPIC_PAIEMENT: 'p',
        KAFKA_TOPIC_MANDAT: 'm',
        KAFKA_TOPIC_PRELEVEMENT: 'r',
        KAFKA_TOPIC_DISTRIBUTION: 'v',
      }),
    ).toEqual({
      test: 't',
      dossier: 'd',
      accuseReception: 'a',
      decision: 'x',
      paiement: 'p',
      mandat: 'm',
      prelevement: 'r',
      distribution: 'v',
    });
  });

  it('topic d’erreur : <topic>.dlq (noms C3)', () => {
    expect(dlq(TOPIC_ACCUSE_RECEPTION)).toBe('scpi.souscription.accuse-reception.v1.dlq');
    expect(dlq(TOPIC_DECISION)).toBe('scpi.souscription.decision.v1.dlq');
  });
});
