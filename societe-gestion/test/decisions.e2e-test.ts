import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { depotDecisions } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';
import type { DepotDecisions, MessageDecision } from '../src/kafka/decisions.js';

// US-14 : décisions envoyées par la SCPI simulée, gardées dans sa base (PostgreSQL 16
// jetable, migrations comprises). Docker requis.
describe('décisions envoyées (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let depot: DepotDecisions;

  const acceptee: MessageDecision = {
    idMessage: 'm-1',
    idDossier: 'BS-2026-001015',
    decision: 'ACCEPTEE',
    iban: 'FR7630006000011234567890189',
    bic: 'AGRIFRPPXXX',
  };
  const refusee: MessageDecision = {
    idMessage: 'm-2',
    idDossier: 'BS-2026-001015',
    decision: 'REFUSEE',
    codeMotif: 'AUTRE',
    libelleMotif: 'Dossier KYC incomplet',
  };

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    depot = depotDecisions(createDb(pool));
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    await pool.query('truncate decision_envoyee');
  });

  it('aucune décision : rien à renvoyer, historique vide', async () => {
    expect(await depot.derniere('BS-2026-001015')).toBeNull();
    expect(await depot.parDossier()).toEqual({});
  });

  it('dernière décision : le message à l’identique (variante doublon)', async () => {
    await depot.enregistrer(acceptee);
    await depot.enregistrer(refusee);
    expect(await depot.derniere('BS-2026-001015')).toEqual(refusee);
  });

  it('historique par dossier, la plus récente d’abord ; idMessage enregistré une fois', async () => {
    await depot.enregistrer(acceptee);
    await depot.enregistrer(acceptee);
    await depot.enregistrer(refusee);
    await depot.enregistrer({ idMessage: 'm-3', idDossier: 'BS-2026-001002', decision: 'REFUSEE' });
    const historique = await depot.parDossier();
    expect(historique['BS-2026-001015']).toEqual([
      {
        idMessage: 'm-2',
        decision: 'REFUSEE',
        libelleMotif: 'Dossier KYC incomplet',
        envoyeeLe: expect.any(String),
      },
      { idMessage: 'm-1', decision: 'ACCEPTEE', libelleMotif: null, envoyeeLe: expect.any(String) },
    ]);
    expect(historique['BS-2026-001002']).toEqual([
      { idMessage: 'm-3', decision: 'REFUSEE', libelleMotif: null, envoyeeLe: expect.any(String) },
    ]);
  });
});
