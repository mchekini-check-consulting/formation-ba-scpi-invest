import { describe, expect, it, vi } from 'vitest';
import { kafkaConfig } from './config.js';
import { purgerKafka, topicsDeLaSouscription, type AdminKafka } from './purge.js';

const CONFIG = kafkaConfig({ KAFKA_BOOTSTRAP_SERVERS: 'kafka:9092' })!;
const DOSSIERS = 'scpi.souscription.dossier.v1';
const DECISIONS = 'scpi.souscription.decision.v1';

// Faux Kafka : topics présents, et pour chacun [premier message, après le dernier]
function fauxAdmin(etat: Record<string, [bigint, bigint]>, autres: string[] = []) {
  const admin = {
    listTopics: vi.fn(async () => [...Object.keys(etat), ...autres]),
    metadata: vi.fn(async ({ topics }: { topics: string[] }) => ({
      topics: new Map(topics.map((t) => [t, { partitionsCount: 1 }])),
    })),
    listOffsets: vi.fn(
      async ({ topics }: { topics: { name: string; partitions: { timestamp: bigint }[] }[] }) =>
        topics.map(({ name, partitions }) => ({
          name,
          partitions: partitions.map((p, partitionIndex) => ({
            partitionIndex,
            offset: etat[name][p.timestamp === -2n ? 0 : 1],
          })),
        })),
    ),
    deleteRecords: vi.fn(async () => []),
    close: vi.fn(async () => undefined),
  };
  return admin satisfies AdminKafka;
}

describe('effacement des messages Kafka (remise à zéro des données de test)', () => {
  it('topics du parcours de souscription, et leurs topics d’erreur', () => {
    expect(topicsDeLaSouscription(CONFIG)).toEqual([
      DOSSIERS,
      'scpi.souscription.accuse-reception.v1',
      DECISIONS,
      'scpi.souscription.paiement.v1',
      'scpi.versement-programme.prelevement.v1',
      'scpi.revenus.distribution.v1',
      'banque.virement.v1',
      'scpi.versement-programme.mandat.v1',
      'banque.mouvement.v1',
      'scpi.souscription.accuse-reception.v1.dlq',
      'scpi.souscription.decision.v1.dlq',
      'scpi.souscription.paiement.v1.dlq',
      'scpi.versement-programme.prelevement.v1.dlq',
      'scpi.revenus.distribution.v1.dlq',
    ]);
  });

  it('efface jusqu’au dernier message ; topic vide, absent ou d’un autre projet : intact', async () => {
    const admin = fauxAdmin({ [DOSSIERS]: [2n, 7n], [DECISIONS]: [4n, 4n] }, ['autre.projet.v1']);
    expect(await purgerKafka(CONFIG, () => admin)).toEqual({ [DOSSIERS]: 5, [DECISIONS]: 0 });
    expect(admin.metadata).toHaveBeenCalledWith({ topics: [DOSSIERS, DECISIONS] });
    expect(admin.deleteRecords).toHaveBeenCalledWith({
      topics: [{ name: DOSSIERS, partitions: [{ partition: 0, offset: 7n }] }],
    });
    expect(admin.close).toHaveBeenCalled();
  });

  it('aucun topic du parcours : rien à effacer', async () => {
    const admin = fauxAdmin({}, ['autre.projet.v1']);
    expect(await purgerKafka(CONFIG, () => admin)).toEqual({});
    expect(admin.deleteRecords).not.toHaveBeenCalled();
  });

  it('tous les topics déjà vides : aucune demande d’effacement', async () => {
    const admin = fauxAdmin({ [DOSSIERS]: [3n, 3n] });
    expect(await purgerKafka(CONFIG, () => admin)).toEqual({ [DOSSIERS]: 0 });
    expect(admin.deleteRecords).not.toHaveBeenCalled();
  });

  it('effacement refusé par Kafka : l’erreur remonte, connexion fermée', async () => {
    const admin = fauxAdmin({ [DOSSIERS]: [0n, 1n] });
    admin.deleteRecords.mockRejectedValue(new Error('Cluster authorization failed'));
    await expect(purgerKafka(CONFIG, () => admin)).rejects.toThrow('authorization');
    expect(admin.close).toHaveBeenCalled();
  });
});
