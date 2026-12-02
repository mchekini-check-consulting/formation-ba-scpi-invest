import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { FournisseurIdentite } from '../auth/fournisseur.js';
import { captureLogs } from '../logging/capture.js';
import { HttpError } from '../logging/http-error.js';
import { routesMesSimulations } from './routes.js';
import type { MesSimulationsService } from './service.js';

const UTILISATEUR = { id: 'u1', email: 'jean@exemple.fr' };
const SAISIE = {
  nom: 'Projet retraite',
  note: 'À comparer avec Mistral',
  lignes: [{ scpiId: 3, parts: 10, type: 'pleine-propriete', dureeDemembrement: null, duree: 10 }],
  montant: 2020,
  revenusNetsAn: 104.5,
  duree: 10,
};

function application(service: Partial<MesSimulationsService>, connecte = true) {
  const fournisseur: FournisseurIdentite = {
    creerCompte: vi.fn(),
    connecter: vi.fn(),
    identifiantDe: vi.fn(),
    utilisateurConnecte: vi.fn().mockResolvedValue(connecte ? UTILISATEUR : null),
  };
  const { log, lignes } = captureLogs();
  const app = createApp(vi.fn(), log, {
    routeurs: [routesMesSimulations(service as MesSimulationsService, fournisseur)],
  });
  return { app, lignes };
}

describe('routes des simulations enregistrées', () => {
  it('GET /simulations et GET /simulations/:id', async () => {
    const lister = vi.fn().mockResolvedValue([{ id: 1 }]);
    const lire = vi.fn().mockResolvedValue({ id: 1 });
    const { app } = application({ lister, lire });
    const liste = await request(app).get('/simulations');
    expect([liste.status, liste.body]).toEqual([200, [{ id: 1 }]]);
    expect(lister).toHaveBeenCalledWith('u1');
    expect((await request(app).get('/simulations/1')).body).toEqual({ id: 1 });
    expect(lire).toHaveBeenCalledWith('u1', '1');
  });

  it('POST /simulations : 201 ; nom et note absents des logs', async () => {
    const enregistrer = vi.fn().mockResolvedValue({ id: 2 });
    const { app, lignes } = application({ enregistrer });
    const res = await request(app).post('/simulations').send(SAISIE);
    expect([res.status, res.body]).toEqual([201, { id: 2 }]);
    expect(enregistrer).toHaveBeenCalledWith('u1', SAISIE);
    expect(JSON.stringify(lignes)).not.toContain('Projet retraite');
    expect(JSON.stringify(lignes)).not.toContain('Mistral');
  });

  it('POST /simulations : 400 avec les erreurs par champ', async () => {
    const enregistrer = vi
      .fn()
      .mockRejectedValue(
        new HttpError(400, 'Merci de corriger les champs signalés.', { erreurs: { nom: 'x' } }),
      );
    const res = await request(application({ enregistrer }).app).post('/simulations').send({});
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ erreurs: { nom: 'x' } });
  });

  it('PUT, PATCH et copie', async () => {
    const mettreAJour = vi.fn().mockResolvedValue({ id: 5 });
    const renommer = vi.fn().mockResolvedValue({ id: 5, nom: 'Autre' });
    const dupliquer = vi.fn().mockResolvedValue({ id: 6 });
    const { app } = application({ mettreAJour, renommer, dupliquer });
    expect((await request(app).put('/simulations/5').send(SAISIE)).status).toBe(200);
    expect(mettreAJour).toHaveBeenCalledWith('u1', '5', SAISIE);
    const renommee = await request(app).patch('/simulations/5').send({ nom: 'Autre' });
    expect(renommee.body).toEqual({ id: 5, nom: 'Autre' });
    expect(renommer).toHaveBeenCalledWith('u1', '5', { nom: 'Autre' });
    const copie = await request(app).post('/simulations/5/copie');
    expect([copie.status, copie.body]).toEqual([201, { id: 6 }]);
    expect(dupliquer).toHaveBeenCalledWith('u1', '5');
  });

  it('DELETE /simulations/:id : 204, 404 si introuvable', async () => {
    const supprimer = vi.fn().mockResolvedValueOnce(undefined);
    const { app } = application({ supprimer });
    expect((await request(app).delete('/simulations/5')).status).toBe(204);
    supprimer.mockRejectedValueOnce(new HttpError(404, 'Simulation introuvable.'));
    expect((await request(app).delete('/simulations/6')).status).toBe(404);
  });

  it('non connecté : 401', async () => {
    const lister = vi.fn();
    const { app } = application({ lister }, false);
    expect((await request(app).get('/simulations')).status).toBe(401);
    expect((await request(app).get('/simulations/1')).status).toBe(401);
    expect((await request(app).post('/simulations').send(SAISIE)).status).toBe(401);
    expect((await request(app).put('/simulations/1').send(SAISIE)).status).toBe(401);
    expect((await request(app).patch('/simulations/1').send({ nom: 'x' })).status).toBe(401);
    expect((await request(app).post('/simulations/1/copie')).status).toBe(401);
    expect((await request(app).delete('/simulations/1')).status).toBe(401);
    expect(lister).not.toHaveBeenCalled();
  });
});
