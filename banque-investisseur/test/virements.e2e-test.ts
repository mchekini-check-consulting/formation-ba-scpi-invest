import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { depotVirements } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';
import { creerServiceVirements } from '../src/virements/service.js';

// US-15 : virements émis par la banque simulée, gardés dans sa base (PostgreSQL 16
// jetable, migrations comprises), Kafka remplacé par un faux envoi. Docker requis.
describe('virements émis (e2e)', () => {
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

  it('virement publié puis gardé ; historique du plus récent au plus ancien', async () => {
    const publier = vi.fn().mockResolvedValue(undefined);
    const service = creerServiceVirements(
      publier,
      'banque.virement.v1',
      depotVirements(createDb(pool)),
    );
    const saisie = {
      ibanBeneficiaire: 'FR7630006000011234567890189',
      bicBeneficiaire: 'AGRIFRPPXXX',
      montant: 3000,
      libelle: 'SIP-COME-20261113-4HX8QA',
    };
    const premier = await service.emettre(saisie);
    const second = await service.emettre({ ...saisie, montant: '2999,99' });
    expect(publier).toHaveBeenCalledTimes(2);
    expect(await service.liste()).toEqual([
      { ...second, emisLe: expect.any(String) },
      { ...premier, emisLe: expect.any(String) },
    ]);
    // Remise à zéro des données de test
    expect(await service.remettreAZero()).toEqual({ virements: 2 });
    expect(await service.liste()).toEqual([]);
  });
});
