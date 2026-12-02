import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { depotMouvements } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';
import { creerServiceMouvements } from '../src/mouvements/service.js';

// US-18 : mouvements reçus sur le compte (prélèvements, revenus), gardés dans la base de
// la banque (PostgreSQL 16 jetable, migrations comprises). Docker requis.
describe('mouvements reçus (e2e)', () => {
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

  it('gardé une fois (relecture du topic), plus récent d’abord, puis remise à zéro', async () => {
    const service = creerServiceMouvements(depotMouvements(createDb(pool)), captureLogs().log);
    const prelevement = {
      idMessage: 'mv-1',
      sens: 'DEBIT',
      nature: 'PRELEVEMENT',
      statut: 'REJETE',
      emetteur: 'Transitions Europe',
      montant: 200,
      date: '2026-12-05',
      libelle: 'Versement programmé V-2002',
      motif: 'Provision insuffisante',
    };
    const revenus = {
      ...prelevement,
      idMessage: 'mv-2',
      sens: 'CREDIT',
      nature: 'REVENUS',
      statut: 'EFFECTUE',
      montant: 37.5,
      date: '2027-01-15',
      libelle: 'Revenus T4 2026 — Transitions Europe',
      motif: null,
    };
    expect(await service.recevoir(JSON.stringify(prelevement))).toBe('enregistre');
    expect(await service.recevoir(JSON.stringify(revenus))).toBe('enregistre');
    expect(await service.recevoir(JSON.stringify(prelevement))).toBe('doublon');
    expect(await service.liste()).toEqual([
      { ...revenus, recuLe: expect.any(String) },
      { ...prelevement, recuLe: expect.any(String) },
    ]);
    expect(await service.vider()).toBe(2);
    expect(await service.liste()).toEqual([]);
  });
});
