import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { toNodeHandler } from 'better-auth/node';
import { sql } from 'drizzle-orm';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { creerAuth, fournisseurBetterAuth } from '../src/auth/better-auth.js';
import { routesComptes } from '../src/comptes/routes.js';
import { creerCompteService } from '../src/comptes/service.js';
import {
  depotAcceptationsCgu,
  depotEstimation,
  depotFiscalite,
  depotPortefeuille,
  depotTentativesConnexion,
  secretDesSessions,
} from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { creerEstimationPortefeuilleService } from '../src/fiscalite/estimation-portefeuille.js';
import { routesEstimationPortefeuille } from '../src/fiscalite/routes-estimation-portefeuille.js';
import { routesFiscalite } from '../src/fiscalite/routes.js';
import { creerFiscaliteService } from '../src/fiscalite/service.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';

// Estimation fiscale du portefeuille (US-07, SCPI-256) câblée comme dans server.ts, sur un
// PostgreSQL 16 jetable : investissements actifs, délai de jouissance, part France,
// paramètres de la migration, informations fiscales, cloisonnement. Docker requis.
describe('estimation fiscale de mon portefeuille (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let app: Express;
  // 30 novembre 2026 : période de décembre 2026 à novembre 2027
  const AUJOURDHUI = new Date('2026-11-30T11:00:00Z');

  const creerCompte = async (email: string) => {
    const motDePasse = 'Tr0pBien!Choisi';
    const compte = await request(app)
      .post('/comptes')
      .send({ email, motDePasse, confirmation: motDePasse, cguAcceptees: true })
      .expect(201);
    return { jeton: `Bearer ${compte.body.jeton}`, id: compte.body.utilisateur.id as string };
  };

  const ajouterDossier = (
    utilisateurId: string,
    scpiId: number,
    montant: number,
    jouissanceLe: string,
    type = 'pleine_propriete',
  ) =>
    pool.query(
      `insert into dossier_investissement
         (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, statut,
          demande_le, jouissance_le)
       values ($1, $2, 'Alpha', $3, 200, $4, $5, 'investissement_actif', now(), $6)`,
      [utilisateurId, scpiId, montant / 200, montant, type, jouissanceLe],
    );

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    const db = createDb(pool);
    const capture = captureLogs();
    const auth = creerAuth(db, await secretDesSessions(db, ''), capture.log);
    const fournisseur = fournisseurBetterAuth(auth);
    app = createApp(() => db.execute(sql`select 1`), capture.log, {
      auth: toNodeHandler(auth),
      routeurs: [
        routesComptes(
          creerCompteService(fournisseur, {
            cgu: depotAcceptationsCgu(db),
            tentatives: depotTentativesConnexion(db),
          }),
          fournisseur,
        ),
        routesFiscalite(creerFiscaliteService(depotFiscalite(db)), fournisseur),
        routesEstimationPortefeuille(
          creerEstimationPortefeuilleService(
            depotEstimation(db),
            depotFiscalite(db),
            depotPortefeuille(db),
            () => AUJOURDHUI,
          ),
          fournisseur,
        ),
      ],
    });
  });

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  it('investissements actifs, délai de jouissance, sans puis avec informations fiscales', async () => {
    const { rows } = await pool.query<{ id: number }>(
      `insert into scpi_catalog (nom, gerant) values ('Alpha', 'Gérant') returning id`,
    );
    const scpiId = rows[0].id;
    await pool.query(
      `insert into scpi_taux_distribution (taux, annee, scpi_id) values (5, 2025, $1)`,
      [scpiId],
    );
    await pool.query(
      `insert into scpi_localisation (pays, pourcentage, scpi_id) values ('France', 100, $1)`,
      [scpiId],
    );
    const moi = await creerCompte('moi@exemple.fr');
    const autre = await creerCompte('autre@exemple.fr');
    // 1 000 €/an déjà en jouissance + 500 €/an en jouissance au 1er mars 2027 (9 mois :
    // 375 €) ; nue-propriété et dossier d'un autre investisseur ignorés
    await ajouterDossier(moi.id, scpiId, 20000, '2026-06-01');
    await ajouterDossier(moi.id, scpiId, 10000, '2027-03-01');
    await ajouterDossier(moi.id, scpiId, 50000, '2026-06-01', 'nue_propriete');
    await ajouterDossier(autre.id, scpiId, 90000, '2026-06-01');

    const sansInformations = await request(app)
      .get('/estimation-fiscale/portefeuille')
      .set('Authorization', moi.jeton)
      .expect(200);
    expect(sansInformations.body).toMatchObject({
      avecInformations: false,
      tauxApplique: 30,
      revenus: 1375,
      impot: 412.5,
      periode: { debut: '2026-12-01', fin: '2027-11-30' },
    });

    await request(app)
      .put('/informations-fiscales')
      .set('Authorization', moi.jeton)
      .send({ revenuNetImposable: 40000, situationFamiliale: 'seul', nombreEnfants: 0 })
      .expect(200);
    const avecInformations = await request(app)
      .get('/estimation-fiscale/portefeuille')
      .set('Authorization', moi.jeton)
      .expect(200);
    // SCPI 100 % France, TMI 30 % : 1 375 × 47,2 %
    expect(avecInformations.body).toMatchObject({
      avecInformations: true,
      foyer: { parts: 1, tmi: 30 },
      revenus: 1375,
      impot: 649,
    });
  });

  it('sans connexion : 401', async () => {
    await request(app).get('/estimation-fiscale/portefeuille').expect(401);
  });
});
