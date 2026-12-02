import { Consumer, MessagesStreamModes, stringDeserializer } from '@platformatic/kafka';
import type { Logger } from 'pino';
import type { KafkaConfig } from '../kafka.js';
import { logger, nomErreur } from '../logging/logger.js';

// US-18 (SCPI-266) : lecture du topic des mouvements (banque.mouvement.v1) par la banque,
// sur le modèle de la société de gestion (societe-gestion/src/kafka/ecoute.ts) : depuis le
// début à chaque démarrage (mode earliest, marque-page jamais enregistré), puis en continu ;
// les mouvements déjà gardés sont ignorés (idMessage). Messages traités un par un, dans
// l'ordre. Kafka injoignable ou erreur de traitement (base indisponible) : nouvelle
// tentative après un délai, depuis le début ; le backend continue de répondre. Logs : état
// de la lecture seulement, jamais le contenu.

// Message reçu de la bibliothèque (champs utiles)
type MessageKafka = { value?: string | null };
type Flux = { on(evenement: string, ecouteur: (arg: never) => void): unknown };
export type Lecteur = {
  consume(options: Record<string, unknown>): Promise<Flux>;
  close(force?: boolean): Promise<void>;
};

export type EtatLecture = { active: boolean; connecte: boolean; erreur: string | null };

export const DELAI_REPRISE_MS = 10_000;

function lecteurPlatformatic(config: KafkaConfig): Lecteur {
  return new Consumer({
    clientId: 'banque-investisseur',
    groupId: config.groupe,
    bootstrapBrokers: config.brokers,
    // Topic pas encore créé (aucun prélèvement encore effectué) : Kafka le crée, au lieu
    // d'une erreur « Unknown topic »
    autocreateTopics: true,
    deserializers: { key: stringDeserializer, value: stringDeserializer },
    // Lecteur arrêté sans prévenir : Kafka le déclare absent au bout de 10 s
    sessionTimeout: 10_000,
    rebalanceTimeout: 10_000,
    heartbeatInterval: 3_000,
  }) as unknown as Lecteur;
}

export function ecouterMouvements(
  recevoir: (valeur: string | null) => Promise<unknown>,
  config: KafkaConfig | null,
  log: Logger = logger,
  creerLecteur: (config: KafkaConfig) => Lecteur = lecteurPlatformatic,
  delaiReprise = DELAI_REPRISE_MS,
) {
  const etat: EtatLecture = { active: config !== null, connecte: false, erreur: null };
  let lecteur: Lecteur | null = null;
  let minuterie: NodeJS.Timeout | null = null;
  let arrete = false;
  let file: Promise<unknown> = Promise.resolve();

  const reprendre = (err: unknown) => {
    if (!lecteur) return; // déjà en reprise (erreur du flux et du traitement à la fois)
    etat.connecte = false;
    etat.erreur = nomErreur(err);
    log.warn(
      { erreur: etat.erreur, delaiMs: delaiReprise },
      'lecture Kafka des mouvements interrompue, nouvelle tentative',
    );
    void lecteur.close(true).catch(() => undefined);
    lecteur = null;
    if (!arrete) minuterie = setTimeout(() => void demarrer(), delaiReprise);
  };

  async function demarrer(): Promise<void> {
    if (!config || arrete) return;
    lecteur = creerLecteur(config);
    try {
      const flux = await lecteur.consume({
        topics: [config.topicMouvement],
        mode: MessagesStreamModes.EARLIEST,
        autocommit: false,
      });
      etat.connecte = true;
      etat.erreur = null;
      log.info(
        { topic: config.topicMouvement, groupe: config.groupe },
        'lecture Kafka des mouvements démarrée depuis le début',
      );
      flux.on('data', (m: MessageKafka) => {
        file = file.then(() => recevoir(m.value ?? null)).catch((err: unknown) => reprendre(err));
      });
      flux.on('error', (err: unknown) => reprendre(err));
    } catch (err) {
      reprendre(err);
    }
  }

  if (config) {
    void demarrer();
  } else {
    log.warn('lecture Kafka des mouvements désactivée : KAFKA_BOOTSTRAP_SERVERS absente');
  }

  return {
    etat: (): EtatLecture => ({ ...etat }),
    async arreter(): Promise<void> {
      arrete = true;
      if (minuterie) clearTimeout(minuterie);
      await lecteur?.close(true);
    },
  };
}

export type EcouteMouvements = ReturnType<typeof ecouterMouvements>;
