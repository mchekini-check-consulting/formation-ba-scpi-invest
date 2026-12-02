import { describe, expect, it } from 'vitest';
import { environnementDe, outilsDisponibles } from './environnement.js';
import { kafkaConfig, producteurKafka, TOPIC_MOUVEMENT, TOPIC_VIREMENT } from './kafka.js';

describe('configuration Kafka de la banque', () => {
  it('sans KAFKA_BOOTSTRAP_SERVERS : désactivée, pas de producteur', () => {
    expect(kafkaConfig({})).toBeNull();
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: ' , ' })).toBeNull();
    expect(producteurKafka(null)).toBeNull();
  });

  it('adresses et topic des virements, remplaçable', () => {
    expect(kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: 'a:9092, b:9092' })).toEqual({
      brokers: ['a:9092', 'b:9092'],
      topicVirement: TOPIC_VIREMENT,
      topicMouvement: TOPIC_MOUVEMENT,
      groupe: 'banque-investisseur',
    });
    expect(TOPIC_VIREMENT).toBe('banque.virement.v1');
    expect(TOPIC_MOUVEMENT).toBe('banque.mouvement.v1');
    expect(
      kafkaConfig({
        KAFKA_BOOTSTRAP_SERVERS: 'a:9092',
        KAFKA_TOPIC_VIREMENT: 'v',
        KAFKA_TOPIC_MOUVEMENT: 'm',
      }),
    ).toMatchObject({ topicVirement: 'v', topicMouvement: 'm' });
  });
});

describe('environnement (outil de test en dev seulement)', () => {
  it.each([
    ['localhost', 'local'],
    ['127.0.0.1', 'local'],
    ['::1', 'local'],
    ['gateway.formation-ba-scpi-invest.dev.check-consulting.net', 'dev'],
    ['gateway.formation-ba-scpi-invest.qualif.check-consulting.net', 'qualif'],
    ['banque-investisseur', null],
  ])('%s -> %j', (hostname, env) => {
    expect(environnementDe(hostname)).toBe(env);
  });

  it('ouvert en local et en dev seulement', () => {
    expect(outilsDisponibles('localhost')).toBe(true);
    expect(outilsDisponibles('gateway.p.dev.exemple.net')).toBe(true);
    expect(outilsDisponibles('gateway.p.prod.exemple.net')).toBe(false);
    expect(outilsDisponibles('banque-investisseur')).toBe(false);
  });
});
