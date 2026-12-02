import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { depotMesSimulations } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import type { SaisieSimulation } from '../src/mes-simulations/regles.js';
import type { DepotMesSimulations } from '../src/mes-simulations/service.js';
import { migrate } from '../src/migrate.js';

// Simulations enregistrées sur un PostgreSQL 16 jetable : chaque investisseur ne voit et ne
// modifie que les siennes. Docker requis.
const SAISIE: SaisieSimulation = {
  nom: 'Première',
  note: 'À comparer',
  lignes: [{ scpiId: 3, parts: 10, type: 'nue-propriete', dureeDemembrement: 5, duree: 12 }],
  montant: 2020.5,
  revenusNetsAn: 104.25,
  duree: 12,
};

describe('simulations enregistrées (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let depot: DepotMesSimulations;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    depot = depotMesSimulations(createDb(pool));
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  it('enregistrer, lire, lister (plus récente d’abord), modifier, supprimer', async () => {
    const premiere = await depot.creer('u1', SAISIE);
    const seconde = await depot.creer('u1', { ...SAISIE, nom: 'Seconde', revenusNetsAn: null });
    await depot.creer('u2', { ...SAISIE, nom: 'Celle de u2' });

    expect(premiere).toMatchObject(SAISIE);
    expect(typeof premiere.creeLe).toBe('string');
    expect(await depot.lire('u1', seconde.id)).toMatchObject({ revenusNetsAn: null });
    expect((await depot.lister('u1')).map((s) => s.nom)).toEqual(['Seconde', 'Première']);

    const renommee = await depot.renommer('u1', premiere.id, 'Retraite');
    expect(renommee?.nom).toBe('Retraite');
    expect(renommee!.modifieLe >= premiere.modifieLe).toBe(true);
    const remplacee = await depot.remplacer('u1', premiere.id, {
      ...SAISIE,
      montant: 10,
      note: null,
    });
    expect(remplacee).toMatchObject({ nom: 'Première', montant: 10, note: null });

    expect(await depot.supprimer('u1', seconde.id)).toBe(true);
    expect((await depot.lister('u1')).map((s) => s.nom)).toEqual(['Première']);
  });

  it('simulation d’un autre investisseur : ni lue, ni modifiée, ni supprimée', async () => {
    const [autre] = await depot.lister('u2');
    expect(await depot.lire('u1', autre.id)).toBeNull();
    expect(await depot.renommer('u1', autre.id, 'Piratée')).toBeNull();
    expect(await depot.remplacer('u1', autre.id, SAISIE)).toBeNull();
    expect(await depot.supprimer('u1', autre.id)).toBe(false);
    expect((await depot.lister('u2'))[0].nom).toBe('Celle de u2');
  });
});
