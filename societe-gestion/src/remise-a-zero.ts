import type { DepotAccuses } from './kafka/accuses.js';
import type { Boite } from './kafka/boite.js';
import type { DepotDecisions } from './kafka/decisions.js';
import type { DepotPrelevements } from './kafka/prelevements.js';
import type { DepotRevenus } from './kafka/revenus.js';
import type { DepotVirements } from './kafka/virements.js';
import { nomErreur } from './logging/logger.js';

// Outil de test « Remettre à zéro les données de test » (dev et poste, écran « Boîte de la
// SCPI ») : la SCPI simulée efface ses accusés (AN-46) et décisions envoyés, ses virements reçus et (US-18)
// ses prélèvements et revenus envoyés, vide sa boîte de réception et ses mandats (mémoire) et efface
// les messages Kafka du parcours de souscription et des versements programmés
// (kafka/purge.ts). Kafka désactivé : seules la base et la mémoire sont vidées. Échec de
// l'effacement Kafka (droits du cluster partagé...) : signalé, la base reste vidée.

export type ResultatKafka =
  | { active: false }
  | { active: true; messagesEffaces: Record<string, number> }
  | { active: true; erreur: string };

export type RemiseAZero = {
  accuses: number;
  decisions: number;
  virements: number;
  prelevements: number;
  revenus: number;
  messagesBoite: number;
  mandats: number;
  kafka: ResultatKafka;
};

export function creerRemiseAZero(dependances: {
  accuses: Pick<DepotAccuses, 'vider'>;
  decisions: Pick<DepotDecisions, 'vider'>;
  virements: Pick<DepotVirements, 'vider'>;
  prelevements: Pick<DepotPrelevements, 'vider'>;
  revenus: Pick<DepotRevenus, 'vider'>;
  boite: Pick<Boite, 'vider'>;
  mandats: Pick<Boite, 'vider'>;
  // Effacement des messages Kafka ; null sans Kafka
  purger: (() => Promise<Record<string, number>>) | null;
}) {
  const { accuses, decisions, virements, prelevements, revenus, boite, mandats, purger } =
    dependances;

  async function effacerKafka(): Promise<ResultatKafka> {
    if (!purger) return { active: false };
    try {
      return { active: true, messagesEffaces: await purger() };
    } catch (err) {
      const message = err instanceof Error && err.message ? ` : ${err.message}` : '';
      return { active: true, erreur: `${nomErreur(err)}${message}` };
    }
  }

  return {
    async remettreAZero(): Promise<RemiseAZero> {
      const resultat = {
        accuses: await accuses.vider(),
        decisions: await decisions.vider(),
        virements: await virements.vider(),
        prelevements: await prelevements.vider(),
        revenus: await revenus.vider(),
      };
      const kafka = await effacerKafka();
      // Après Kafka : un message lu pendant l'effacement ne reste pas dans la boîte
      return { ...resultat, messagesBoite: boite.vider(), mandats: mandats.vider(), kafka };
    },
  };
}

export type ServiceRemiseAZero = ReturnType<typeof creerRemiseAZero>;
