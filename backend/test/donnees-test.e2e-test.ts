import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { depotDonneesTest } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';

// Remise à zéro des données de test sur un PostgreSQL 16 jetable : demandes et messages
// traités effacés, catalogue gardé. Docker requis.
describe('remise à zéro des données de test (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  const compter = async (table: string) =>
    Number((await pool.query(`select count(*) as n from ${table}`)).rows[0].n);

  it('dossiers et messages traités effacés, catalogue gardé', async () => {
    await pool.query(`insert into scpi_catalog (nom, code) values ('Comète', 'COME')`);
    for (const statut of ['demande_envoyee', 'investissement_actif']) {
      await pool.query(
        `insert into dossier_investissement
           (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, statut)
         values ('u1', 1, 'Comète', 12, 250, 3000, 'pleine_propriete', $1)`,
        [statut],
      );
    }
    await pool.query(`insert into message_recu (id_message, topic) values ('m-1', 't')`);
    // US-18 : un revenu reçu sur le dossier actif (il pointe vers le dossier)
    await pool.query(
      `insert into revenu_recu
         (dossier_id, utilisateur_id, scpi_id, scpi_nom, reference_paiement, periode_debut,
          periode_fin, montant_par_part, nombre_parts, mois_en_jouissance, montant, verse_le,
          id_message)
       select id, 'u1', 1, 'Comète', 'SIP-COME-20261113-4HX8QA', '2026-10', '2026-12', 2.5, 12,
              3, 30, '2027-01-15', 'r-1'
       from dossier_investissement where statut = 'investissement_actif'`,
    );

    expect(await depotDonneesTest(createDb(pool)).viderDemandes()).toEqual({
      dossiers: 2,
      messagesTraites: 1,
      revenus: 1,
    });
    expect(await compter('revenu_recu')).toBe(0);
    expect(await compter('dossier_investissement')).toBe(0);
    expect(await compter('message_recu')).toBe(0);
    expect(await compter('scpi_catalog')).toBe(1);
  });

  it('US-18 : date de dépôt antidatée (10 h à Paris) ; dates du dossier en jour de Paris', async () => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into dossier_investissement
         (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, statut,
          demande_le, accuse_reception_le, paiement_le)
       values ('u1', 1, 'Comète', 12, 250, 3000, 'pleine_propriete', 'investissement_actif',
               '2026-12-02T09:00:00Z', '2026-01-20T23:30:00Z', '2026-01-25T10:00:00Z')
       returning id`,
    );
    const id = Number(rows[0].id);
    const depot = depotDonneesTest(createDb(pool));
    expect(await depot.datesDossier(id)).toEqual({
      demandeLe: new Date('2026-12-02T09:00:00Z'),
      accuseReceptionLe: '2026-01-21', // 23 h 30 UTC = le lendemain à Paris
      paiementLe: '2026-01-25',
    });
    expect(await depot.changerDateDepot(id, '2026-01-15')).toEqual(
      new Date('2026-01-15T09:00:00Z'),
    );
    expect(await depot.datesDossier(id + 1000)).toBeNull();
  });
});
