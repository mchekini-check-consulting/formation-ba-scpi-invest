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

    expect(await depotDonneesTest(createDb(pool)).viderDemandes()).toEqual({
      dossiers: 2,
      messagesTraites: 1,
    });
    expect(await compter('dossier_investissement')).toBe(0);
    expect(await compter('message_recu')).toBe(0);
    expect(await compter('scpi_catalog')).toBe(1);
  });
});
