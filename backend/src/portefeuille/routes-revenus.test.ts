import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { FournisseurIdentite } from '../auth/fournisseur.js';
import { captureLogs } from '../logging/capture.js';
import {
  creerRevenusRecusService,
  presenterRevenus,
  type LigneRevenu,
  type RevenusRecusService,
} from './revenus-recus.js';
import { routesRevenusRecus } from './routes-revenus.js';

const UTILISATEUR = { id: 'u1', email: 'jean@exemple.fr' };

const ligne = (surcharge: Partial<LigneRevenu> = {}): LigneRevenu => ({
  id: 1,
  scpiNom: 'Transitions Europe',
  dossierId: 1050,
  dossierDemandeLe: new Date('2026-11-26T10:00:00Z'),
  periodeDebut: '2026-10',
  periodeFin: '2026-12',
  nombreParts: 5,
  montant: 37.5,
  verseLe: '2027-01-15',
  ...surcharge,
});

function application(service: Partial<RevenusRecusService>, connecte = true) {
  const fournisseur: FournisseurIdentite = {
    creerCompte: vi.fn(),
    connecter: vi.fn(),
    identifiantDe: vi.fn(),
    utilisateurConnecte: vi.fn().mockResolvedValue(connecte ? UTILISATEUR : null),
  };
  const { log, lignes } = captureLogs();
  const app = createApp(vi.fn(), log, {
    routeurs: [routesRevenusRecus(service as RevenusRecusService, fournisseur)],
  });
  return { app, lignes };
}

describe('revenus reçus du portefeuille (US-18)', () => {
  it('présentation : numéro du dossier, plus récent d’abord, total au centime', () => {
    expect(
      presenterRevenus([
        ligne({ id: 1, verseLe: '2026-10-15', montant: 12.1 }),
        ligne({ id: 3, verseLe: '2027-01-15', montant: 0.2, dossierId: 7 }),
        ligne({ id: 2, verseLe: '2027-01-15', montant: 37.5 }),
      ]),
    ).toEqual({
      revenus: [
        expect.objectContaining({ id: 3, numeroDossier: 'BS-2026-000007', montant: 0.2 }),
        {
          id: 2,
          scpiNom: 'Transitions Europe',
          numeroDossier: 'BS-2026-001050',
          periodeDebut: '2026-10',
          periodeFin: '2026-12',
          nombreParts: 5,
          montant: 37.5,
          verseLe: '2027-01-15',
        },
        expect.objectContaining({ id: 1 }),
      ],
      total: 49.8,
    });
  });

  it('aucun revenu : liste vide, total 0', () => {
    expect(presenterRevenus([])).toEqual({ revenus: [], total: 0 });
  });

  it('GET /portefeuille/revenus : revenus de l’investisseur connecté, logs sans montant', async () => {
    const revenus = vi.fn().mockResolvedValue([ligne({ montant: 4321 })]);
    const { app, lignes } = application(creerRevenusRecusService({ revenus }));

    const res = await request(app)
      .get('/portefeuille/revenus')
      .set('Authorization', 'Bearer jeton')
      .expect(200);

    expect(res.body).toMatchObject({ total: 4321, revenus: [{ scpiNom: 'Transitions Europe' }] });
    expect(revenus).toHaveBeenCalledWith('u1');
    expect(lignes.at(-1)).toMatchObject({
      layer: 'controller',
      method: 'listerRevenusRecus',
      nombreRevenus: 1,
    });
    const texte = JSON.stringify(lignes);
    expect(texte).not.toContain('Transitions Europe');
    expect(texte).not.toContain('4321');
  });

  it('non connecté : 401', async () => {
    const listerRevenusRecus = vi.fn();
    const { app } = application({ listerRevenusRecus }, false);
    await request(app).get('/portefeuille/revenus').expect(401);
    expect(listerRevenusRecus).not.toHaveBeenCalled();
  });
});
