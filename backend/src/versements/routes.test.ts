import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { FournisseurIdentite } from '../auth/fournisseur.js';
import { captureLogs } from '../logging/capture.js';
import { HttpError } from '../logging/http-error.js';
import { routesVersements } from './routes.js';
import type { VersementsService } from './service.js';

const UTILISATEUR = { id: 'u1', email: 'jean@exemple.fr' };
const IBAN = 'FR7630006000011234567890189';
const SAISIE = {
  scpiId: 1,
  parcours: 'deja_porteur',
  nombreParts: 1,
  intervalleMois: 3,
  datePremierPrelevement: '2026-12-05',
  iban: IBAN,
  mandatAccepte: true,
};

function application(service: Partial<VersementsService>, connecte = true) {
  const fournisseur: FournisseurIdentite = {
    creerCompte: vi.fn(),
    connecter: vi.fn(),
    identifiantDe: vi.fn(),
    utilisateurConnecte: vi.fn().mockResolvedValue(connecte ? UTILISATEUR : null),
  };
  const { log, lignes } = captureLogs();
  const app = createApp(vi.fn(), log, {
    routeurs: [routesVersements(service as VersementsService, fournisseur)],
  });
  return { app, lignes };
}

describe('routes des versements programmés (US-17, SCPI-265)', () => {
  it('GET /versements/contexte : contexte de l’investisseur connecté', async () => {
    const contexte = vi.fn().mockResolvedValue({ scpis: [], datePremierPrelevementMin: 'x' });
    const { app } = application({ contexte });
    const res = await request(app).get('/versements/contexte');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ scpis: [], datePremierPrelevementMin: 'x' });
    expect(contexte).toHaveBeenCalledWith('u1');
  });

  it('POST /versements : 201 et versement créé ; IBAN absent des logs', async () => {
    const creer = vi.fn().mockResolvedValue({ id: 2002, numero: 'V-2002' });
    const { app, lignes } = application({ creer });
    const res = await request(app).post('/versements').send(SAISIE);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 2002, numero: 'V-2002' });
    expect(creer).toHaveBeenCalledWith('u1', SAISIE);
    expect(JSON.stringify(lignes)).not.toContain(IBAN);
  });

  it('POST /versements : 400 avec les erreurs par champ', async () => {
    const creer = vi.fn().mockRejectedValue(
      new HttpError(400, 'Merci de corriger les champs signalés.', {
        erreurs: { iban: 'IBAN invalide' },
      }),
    );
    const { app } = application({ creer });
    const res = await request(app)
      .post('/versements')
      .send({ ...SAISIE, iban: 'FR00' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ erreurs: { iban: 'IBAN invalide' } });
  });

  it('AN-01 : POST /versements sans profil investisseur validé : 403', async () => {
    const creer = vi.fn().mockRejectedValue(new HttpError(403, 'Profil investisseur requis'));
    const { app } = application({ creer });
    const res = await request(app).post('/versements').send(SAISIE);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Profil investisseur requis');
  });

  it('non connecté : 401', async () => {
    const contexte = vi.fn();
    const { app } = application({ contexte, creer: vi.fn() }, false);
    expect((await request(app).get('/versements/contexte')).status).toBe(401);
    expect((await request(app).post('/versements').send(SAISIE)).status).toBe(401);
    expect(contexte).not.toHaveBeenCalled();
  });
});
