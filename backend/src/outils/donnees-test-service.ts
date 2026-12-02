import type { Logger } from 'pino';
import { idDepuisNumero, numeroDossier } from '../demandes/service.js';
import { HttpError } from '../logging/http-error.js';
import { logger } from '../logging/logger.js';
import { loggable } from '../logging/service.js';
import { lireDate } from '../reception/paiement-service.js';
import { aujourdhuiParis } from '../versements/regles.js';

// Outil de test « Remise à zéro des données de test » (dev et poste seulement), appelé par
// l'écran « Boîte de la SCPI » : efface toutes les demandes d'investissement et les
// messages Kafka déjà traités (règle C3), pour repartir d'un parcours de souscription vide.
// Comptes, KYC, profils, catalogue et paramètres sont gardés.

// US-18 : revenus = revenus reçus effacés
export type DemandesEffacees = { dossiers: number; messagesTraites: number; revenus: number };

// US-18, outil de test (option 1 validée par le BA le 02/12/2026) : antidater la date de
// dépôt d'un dossier, pour tester des investissements anciens avec un affichage cohérent.
// Dates du dossier, en jour de Paris (AAAA-MM-JJ), pour les contrôles :
export type DatesDossier = {
  demandeLe: Date;
  accuseReceptionLe: string | null;
  paiementLe: string | null;
};

export const ERREURS_DATE_DEPOT = {
  numero: 'Numéro de dossier attendu au format BS-<année>-<numéro>.',
  date: 'Date de dépôt attendue au format AAAA-MM-JJ.',
  inconnu: 'Dossier inconnu.',
  // L'année est dans le numéro du dossier (BS-2026-…), que la SCPI connaît déjà
  annee: 'La date de dépôt doit rester dans la même année (le numéro du dossier en dépend).',
  futur: 'La date de dépôt ne peut pas être dans le futur.',
  apresAccuse: 'La date de dépôt doit précéder l’accusé de réception de la SCPI.',
  apresPaiement: 'La date de dépôt doit précéder le paiement.',
} as const;

export type DepotDonneesTest = {
  // Dans une transaction : dossiers d'investissement et messages reçus traités
  viderDemandes(): Promise<DemandesEffacees>;
  datesDossier(id: number): Promise<DatesDossier | null>;
  // Date de dépôt fixée au jour donné, 10 h à Paris ; renvoie la nouvelle date
  changerDateDepot(id: number, jour: string): Promise<Date>;
};

const ANNEE_PARIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' });

export function creerDonneesTestService(
  depot: DepotDonneesTest,
  log: Logger = logger,
  maintenant: () => Date = () => new Date(),
) {
  async function antidater(numero: unknown, date: unknown) {
    const id = idDepuisNumero(numero);
    if (id === null) throw new HttpError(400, ERREURS_DATE_DEPOT.numero);
    const jour = lireDate(date);
    if (!jour) throw new HttpError(400, ERREURS_DATE_DEPOT.date);
    const dates = await depot.datesDossier(id);
    if (!dates) throw new HttpError(404, ERREURS_DATE_DEPOT.inconnu);
    if (jour.slice(0, 4) !== ANNEE_PARIS.format(dates.demandeLe)) {
      throw new HttpError(400, ERREURS_DATE_DEPOT.annee);
    }
    if (jour > aujourdhuiParis(maintenant())) throw new HttpError(400, ERREURS_DATE_DEPOT.futur);
    if (dates.accuseReceptionLe && jour > dates.accuseReceptionLe) {
      throw new HttpError(400, ERREURS_DATE_DEPOT.apresAccuse);
    }
    if (dates.paiementLe && jour > dates.paiementLe) {
      throw new HttpError(400, ERREURS_DATE_DEPOT.apresPaiement);
    }
    const demandeLe = await depot.changerDateDepot(id, jour);
    return { numero: numeroDossier(id, demandeLe), demandeLe: demandeLe.toISOString() };
  }

  return loggable(
    'DonneesTestService',
    { remettreAZero: () => depot.viderDemandes(), antidater },
    log,
  );
}

export type DonneesTestService = ReturnType<typeof creerDonneesTestService>;
