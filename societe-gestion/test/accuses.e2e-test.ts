import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { depotAccuses } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';
import type { DepotAccuses, MessageAccuse } from '../src/kafka/accuses.js';

// AN-46 : accusés de réception envoyés par la SCPI simulée, gardés dans sa base
// (PostgreSQL 16 jetable, migrations comprises). Docker requis.
describe('accusés envoyés (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let depot: DepotAccuses;

  const premier: MessageAccuse = {
    idMessage: 'a-1',
    idDossier: 'BS-2026-001015',
    dateReception: '2026-01-20T12:00:00.000Z',
  };
  const second: MessageAccuse = {
    idMessage: 'a-2',
    idDossier: 'BS-2026-001015',
    dateReception: '2026-01-21T12:00:00.000Z',
  };

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    depot = depotAccuses(createDb(pool));
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    await pool.query('truncate accuse_envoye');
  });

  it('aucun accusé : pas de décision possible, rien affiché', async () => {
    expect(await depot.dernier('BS-2026-001015')).toBeNull();
    expect(await depot.parDossier()).toEqual({});
  });

  it('dernier accusé du dossier, à l’identique ; idMessage enregistré une fois', async () => {
    await depot.enregistrer(premier);
    await depot.enregistrer(premier);
    await depot.enregistrer(second);
    expect(await depot.dernier('BS-2026-001015')).toEqual(second);
    expect(await depot.parDossier()).toEqual({
      'BS-2026-001015': {
        idMessage: 'a-2',
        dateReception: '2026-01-21T12:00:00.000Z',
        envoyeLe: expect.any(String),
      },
    });
  });

  it('remise à zéro : tous les accusés effacés', async () => {
    await depot.enregistrer(premier);
    await depot.enregistrer(second);
    expect(await depot.vider()).toBe(2);
    expect(await depot.dernier('BS-2026-001015')).toBeNull();
  });
});
