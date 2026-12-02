import type { LigneSimulationEnregistree } from '../db/schema.js';
import { ERREUR_SAISIE } from '../demandes/service.js';
import { HttpError } from '../logging/http-error.js';
import { loggable } from '../logging/service.js';
import {
  NOM_INVALIDE,
  nomDeCopie,
  type SaisieSimulation,
  SIMULATION_INTROUVABLE,
  verifierNom,
  verifierSaisie,
} from './regles.js';

// Simulations enregistrées de l'investisseur connecté (écran « Mes simulations », fenêtre
// « Enregistrer la simulation » de l'écran Simuler) : lister (plus récentes d'abord), lire
// (pour rouvrir), enregistrer, mettre à jour, renommer, dupliquer, supprimer. Chacun ne voit
// et ne modifie que les siennes : une simulation d'un autre investisseur est
// « introuvable » (404). Noms, notes et lignes : jamais dans les logs.

export type SimulationEnregistree = {
  id: number;
  nom: string;
  note: string | null;
  lignes: LigneSimulationEnregistree[];
  montant: number;
  revenusNetsAn: number | null;
  duree: number;
  creeLe: string;
  modifieLe: string;
};

export type DepotMesSimulations = {
  lister(utilisateurId: string): Promise<SimulationEnregistree[]>;
  // null : pas de simulation de cet id pour cet investisseur (de même pour les suivantes)
  lire(utilisateurId: string, id: number): Promise<SimulationEnregistree | null>;
  creer(utilisateurId: string, saisie: SaisieSimulation): Promise<SimulationEnregistree>;
  remplacer(
    utilisateurId: string,
    id: number,
    saisie: SaisieSimulation,
  ): Promise<SimulationEnregistree | null>;
  renommer(utilisateurId: string, id: number, nom: string): Promise<SimulationEnregistree | null>;
  supprimer(utilisateurId: string, id: number): Promise<boolean>;
};

const introuvable = () => new HttpError(404, SIMULATION_INTROUVABLE);

function idOuErreur(valeur: unknown): number {
  const id = Number(valeur);
  if (!Number.isSafeInteger(id) || id <= 0) throw introuvable();
  return id;
}

function saisieOuErreur(corps: Record<string, unknown>): SaisieSimulation {
  const verifiee = verifierSaisie(corps);
  if ('erreurs' in verifiee) {
    throw new HttpError(400, ERREUR_SAISIE, { erreurs: verifiee.erreurs });
  }
  return verifiee.saisie;
}

function trouvee<T>(valeur: T | null): T {
  if (valeur === null) throw introuvable();
  return valeur;
}

export function creerMesSimulationsService(depot: DepotMesSimulations) {
  async function lister(utilisateurId: string) {
    return depot.lister(utilisateurId);
  }

  async function lire(utilisateurId: string, id: unknown) {
    return trouvee(await depot.lire(utilisateurId, idOuErreur(id)));
  }

  async function enregistrer(utilisateurId: string, corps: Record<string, unknown>) {
    return depot.creer(utilisateurId, saisieOuErreur(corps));
  }

  async function mettreAJour(utilisateurId: string, id: unknown, corps: Record<string, unknown>) {
    const numero = idOuErreur(id);
    return trouvee(await depot.remplacer(utilisateurId, numero, saisieOuErreur(corps)));
  }

  async function renommer(utilisateurId: string, id: unknown, corps: Record<string, unknown>) {
    const numero = idOuErreur(id);
    const nom = verifierNom(corps.nom);
    if (nom === null) throw new HttpError(400, ERREUR_SAISIE, { erreurs: { nom: NOM_INVALIDE } });
    return trouvee(await depot.renommer(utilisateurId, numero, nom));
  }

  // Copie : même saisie et même résultat, nom « <nom> (copie) »
  async function dupliquer(utilisateurId: string, id: unknown) {
    const {
      id: _id,
      creeLe: _cree,
      modifieLe: _modifie,
      ...origine
    } = trouvee(await depot.lire(utilisateurId, idOuErreur(id)));
    return depot.creer(utilisateurId, { ...origine, nom: nomDeCopie(origine.nom) });
  }

  async function supprimer(utilisateurId: string, id: unknown) {
    if (!(await depot.supprimer(utilisateurId, idOuErreur(id)))) throw introuvable();
  }

  return loggable('MesSimulationsService', {
    lister,
    lire,
    enregistrer,
    mettreAJour,
    renommer,
    dupliquer,
    supprimer,
  });
}

export type MesSimulationsService = ReturnType<typeof creerMesSimulationsService>;
