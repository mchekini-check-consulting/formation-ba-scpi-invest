import type { Logger } from 'pino';
import { logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';

// Outil de test « Remise à zéro des données de test » (dev et poste seulement), appelé par
// l'écran « Boîte de la SCPI » : efface toutes les demandes d'investissement et les
// messages Kafka déjà traités (règle C3), pour repartir d'un parcours de souscription vide.
// Comptes, KYC, profils, catalogue et paramètres sont gardés.

export type DemandesEffacees = { dossiers: number; messagesTraites: number };

export type DepotDonneesTest = {
  // Dans une transaction : dossiers d'investissement et messages reçus traités
  viderDemandes(): Promise<DemandesEffacees>;
};

export function creerDonneesTestService(depot: DepotDonneesTest, log: Logger = logger) {
  return loggable('DonneesTestService', { remettreAZero: () => depot.viderDemandes() }, log);
}

export type DonneesTestService = ReturnType<typeof creerDonneesTestService>;
