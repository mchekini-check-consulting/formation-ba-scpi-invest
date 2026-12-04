import { randomUUID } from 'node:crypto';
import { jsonSerializer, Producer, stringSerializer } from '@platformatic/kafka';
import type { KafkaConfig } from './config.js';
import { dateSaisie } from './dates.js';

// Outil de test (EN-04 RG2, US-13) : la SCPI simulée envoie à SCPI Invest l'accusé de
// réception d'un dossier, sur scpi.souscription.accuse-reception.v1 (contrat C3 :
// idMessage, idDossier, dateReception). Trois variantes pour démontrer les règles C3 :
//   normal   -> nouvel idMessage, date de maintenant (US-18, outil de test : ou la date de
//               réception choisie, à midi UTC)
//   doublon  -> renvoie à l'identique le dernier accusé envoyé pour ce dossier
//   invalide -> sans dateReception (champ obligatoire absent)
// Le message ne contient aucune donnée de l'investisseur.
// AN-46 : seul l'accusé « normal » compte comme envoyé ; il est gardé en base
// (src/db/depots.ts) et ouvre la décision (decisions.ts : ni acceptation ni refus sans lui).
export const VARIANTES = ['normal', 'doublon', 'invalide'] as const;
export type Variante = (typeof VARIANTES)[number];

export type MessageAccuse = { idMessage: string; idDossier: string; dateReception?: string };
export type Publier = (topic: string, cle: string, message: object) => Promise<unknown>;

// Dernier accusé envoyé pour un dossier, tel qu'affiché dans l'écran de test
export type AccuseEnvoye = { idMessage: string; dateReception: string | null; envoyeLe: string };

// AN-46 : accusés envoyés (variante normal), gardés en base : ils survivent à un
// redémarrage du simulateur (déploiement en dev)
export type DepotAccuses = {
  enregistrer(message: MessageAccuse): Promise<void>;
  // Dernier accusé envoyé pour ce dossier (variante doublon, décision possible), ou null
  dernier(idDossier: string): Promise<MessageAccuse | null>;
  // Dernier accusé envoyé, par dossier
  parDossier(): Promise<Record<string, AccuseEnvoye>>;
  // Remise à zéro des données de test : tous les accusés, renvoie leur nombre
  vider(): Promise<number>;
};

// Erreur à renvoyer telle quelle à l'écran (code HTTP + message en français)
export class ErreurEnvoi extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ErreurEnvoi';
  }
}

export const KAFKA_DESACTIVE =
  'Envoi Kafka désactivé : KAFKA_BOOTSTRAP_SERVERS absente dans cet environnement.';
// Numéro du dossier au format du marché (backend : demandes/service.ts) : BS-2026-001041
export const FORMAT_DOSSIER = /^BS-\d{4}-\d{6,15}$/;

export function creerEnvoiAccuses(
  publier: Publier | null,
  topic: string,
  depot: DepotAccuses,
  maintenant = () => new Date(),
  nouvelId: () => string = randomUUID,
) {
  return {
    async envoyer(
      idDossier: unknown,
      variante: unknown,
      dateReception?: unknown,
    ): Promise<MessageAccuse> {
      if (typeof idDossier !== 'string' || !FORMAT_DOSSIER.test(idDossier)) {
        throw new ErreurEnvoi(400, 'idDossier attendu au format BS-<année>-<numéro>.');
      }
      if (!VARIANTES.includes(variante as Variante)) {
        throw new ErreurEnvoi(400, `variante attendue : ${VARIANTES.join(', ')}.`);
      }
      const choisie = dateSaisie(dateReception, 'dateReception');
      if (!publier) throw new ErreurEnvoi(503, KAFKA_DESACTIVE);

      let message: MessageAccuse;
      if (variante === 'doublon') {
        const dernier = await depot.dernier(idDossier);
        if (!dernier) {
          throw new ErreurEnvoi(409, 'Aucun accusé déjà envoyé pour ce dossier : rien à renvoyer.');
        }
        message = dernier;
      } else {
        message = { idMessage: nouvelId(), idDossier };
        if (variante === 'normal') {
          message.dateReception = choisie
            ? new Date(`${choisie}T12:00:00Z`).toISOString()
            : maintenant().toISOString();
        }
      }
      await publier(topic, idDossier, message);
      // Enregistré seulement une fois publié : un accusé non envoyé n'ouvre pas la décision
      if (variante === 'normal') await depot.enregistrer(message);
      return message;
    },
    historique: () => depot.parDossier(),
  };
}

export type EnvoiAccuses = ReturnType<typeof creerEnvoiAccuses>;

// Producteur Kafka réel ; null sans configuration (envoi désactivé, 503)
export function producteurKafka(config: KafkaConfig | null) {
  if (!config) return null;
  const producteur = new Producer<string, object, string, string>({
    clientId: 'societe-gestion',
    bootstrapBrokers: config.brokers,
    autocreateTopics: true,
    idempotent: true,
    serializers: { key: stringSerializer, value: jsonSerializer },
  });
  const publier: Publier = (topic, cle, message) =>
    producteur.send({ messages: [{ topic, key: cle, value: message }] });
  return { publier, fermer: () => producteur.close() };
}
