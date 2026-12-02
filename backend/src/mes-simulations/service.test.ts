import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../logging/http-error.js';
import { NOM_INVALIDE, SIMULATION_INTROUVABLE } from './regles.js';
import { creerMesSimulationsService, type DepotMesSimulations } from './service.js';

const LIGNE = {
  scpiId: 3,
  parts: 10,
  type: 'pleine-propriete' as const,
  dureeDemembrement: null,
  duree: 10,
};
const SAISIE = {
  nom: 'Ma simulation',
  note: null,
  lignes: [LIGNE],
  montant: 2020,
  revenusNetsAn: 104.5,
  duree: 10,
};
const SIMULATION = {
  id: 12,
  ...SAISIE,
  creeLe: '2026-12-02T10:00:00.000Z',
  modifieLe: '2026-12-02T10:00:00.000Z',
};

function service(depot: Partial<DepotMesSimulations> = {}) {
  const complet: DepotMesSimulations = {
    lister: vi.fn().mockResolvedValue([SIMULATION]),
    lire: vi.fn().mockResolvedValue(SIMULATION),
    creer: vi.fn().mockResolvedValue(SIMULATION),
    remplacer: vi.fn().mockResolvedValue(SIMULATION),
    renommer: vi.fn().mockResolvedValue({ ...SIMULATION, nom: 'Autre' }),
    supprimer: vi.fn().mockResolvedValue(true),
    ...depot,
  };
  return { s: creerMesSimulationsService(complet), depot: complet };
}

async function erreur(promesse: Promise<unknown>) {
  try {
    await promesse;
  } catch (e) {
    return e as HttpError;
  }
  throw new Error('erreur attendue');
}

describe('service des simulations enregistrées', () => {
  it('lister et lire celles de l’investisseur', async () => {
    const { s, depot } = service();
    expect(await s.lister('u1')).toEqual([SIMULATION]);
    expect(depot.lister).toHaveBeenCalledWith('u1');
    expect(await s.lire('u1', '12')).toEqual(SIMULATION);
    expect(depot.lire).toHaveBeenCalledWith('u1', 12);
  });

  it('enregistrer et mettre à jour : saisie contrôlée', async () => {
    const { s, depot } = service();
    await s.enregistrer('u1', { ...SAISIE, nom: ' Ma simulation ' });
    expect(depot.creer).toHaveBeenCalledWith('u1', SAISIE);
    await s.mettreAJour('u1', '12', SAISIE);
    expect(depot.remplacer).toHaveBeenCalledWith('u1', 12, SAISIE);
  });

  it('saisie invalide : 400 avec un message par champ, rien d’enregistré', async () => {
    const { s, depot } = service();
    const e = await erreur(s.enregistrer('u1', { ...SAISIE, nom: '' }));
    expect([e.status, e.details]).toEqual([400, { erreurs: { nom: NOM_INVALIDE } }]);
    expect((await erreur(s.mettreAJour('u1', '12', {}))).status).toBe(400);
    expect(depot.creer).not.toHaveBeenCalled();
    expect(depot.remplacer).not.toHaveBeenCalled();
  });

  it('renommer', async () => {
    const { s, depot } = service();
    expect((await s.renommer('u1', '12', { nom: 'Autre' })).nom).toBe('Autre');
    expect(depot.renommer).toHaveBeenCalledWith('u1', 12, 'Autre');
    expect((await erreur(s.renommer('u1', '12', { nom: ' ' }))).status).toBe(400);
  });

  it('dupliquer : même contenu, nom « (copie) »', async () => {
    const { s, depot } = service();
    await s.dupliquer('u1', '12');
    expect(depot.creer).toHaveBeenCalledWith('u1', { ...SAISIE, nom: 'Ma simulation (copie)' });
  });

  it('404 si absente, d’un autre investisseur ou id invalide', async () => {
    const { s, depot } = service({
      lire: vi.fn().mockResolvedValue(null),
      remplacer: vi.fn().mockResolvedValue(null),
      renommer: vi.fn().mockResolvedValue(null),
      supprimer: vi.fn().mockResolvedValue(false),
    });
    const absente = await erreur(s.lire('u1', '99'));
    expect([absente.status, absente.message]).toEqual([404, SIMULATION_INTROUVABLE]);
    expect((await erreur(s.mettreAJour('u1', '99', SAISIE))).status).toBe(404);
    expect((await erreur(s.renommer('u1', '99', { nom: 'x' }))).status).toBe(404);
    expect((await erreur(s.dupliquer('u1', '99'))).status).toBe(404);
    expect((await erreur(s.supprimer('u1', '99'))).status).toBe(404);
    expect((await erreur(s.supprimer('u1', 'abc'))).status).toBe(404);
    expect((await erreur(s.lire('u1', '-1'))).status).toBe(404);
    expect(depot.creer).not.toHaveBeenCalled();
  });

  it('supprimer', async () => {
    const { s, depot } = service();
    await s.supprimer('u1', '12');
    expect(depot.supprimer).toHaveBeenCalledWith('u1', 12);
  });
});
