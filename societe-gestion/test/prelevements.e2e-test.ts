import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { depotPrelevements } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';
import type { DepotPrelevements, MessagePrelevement } from '../src/kafka/prelevements.js';

// US-18 : prélèvements envoyés par la SCPI simulée, gardés dans sa base (PostgreSQL 16
// jetable, migrations comprises). Docker requis.
describe('prélèvements envoyés (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let depot: DepotPrelevements;

  const effectue: MessagePrelevement = {
    idMessage: 'p-1',
    idVersement: 'V-2002',
    resultat: 'EFFECTUE',
    datePrelevement: '2026-12-05',
    montant: 200,
    referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
    nombreParts: 1,
    prixPart: 200,
    dateJouissance: '2027-04-01',
  };
  const rejete: MessagePrelevement = {
    idMessage: 'p-2',
    idVersement: 'V-2002',
    resultat: 'REJETE',
    datePrelevement: '2027-03-05',
    montant: 200,
    codeMotif: 'AUTRE',
    libelleMotif: 'Provision insuffisante',
  };

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    depot = depotPrelevements(createDb(pool));
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    await pool.query('truncate prelevement_envoye');
  });

  it('aucun prélèvement : nombre 0, rien à renvoyer, historique vide', async () => {
    expect(await depot.nombre('V-2002')).toBe(0);
    expect(await depot.dernier('V-2002')).toBeNull();
    expect(await depot.parVersement()).toEqual({});
  });

  it('nombre, dernier, référence prise ; idMessage enregistré une fois', async () => {
    await depot.enregistrer(effectue, 'TREU');
    await depot.enregistrer(effectue, 'TREU');
    await depot.enregistrer(rejete, 'TREU');
    expect(await depot.nombre('V-2002')).toBe(2);
    expect(await depot.nombre('V-2003')).toBe(0);
    expect(await depot.dernier('V-2002')).toEqual(rejete);
    expect(await depot.referencePrise('PRL-TREU-20261205-4HX8QA')).toBe(true);
    expect(await depot.referencePrise('PRL-TREU-20261205-5JK9RB')).toBe(false);
  });

  it('historique par versement, le plus récent d’abord ; remise à zéro', async () => {
    await depot.enregistrer(effectue, 'TREU');
    await depot.enregistrer(rejete, 'TREU');
    expect(await depot.parVersement()).toEqual({
      'V-2002': [
        expect.objectContaining({
          idMessage: 'p-2',
          resultat: 'REJETE',
          libelleMotif: 'Provision insuffisante',
          referencePrelevement: null,
        }),
        expect.objectContaining({
          idMessage: 'p-1',
          resultat: 'EFFECTUE',
          montant: 200,
          nombreParts: 1,
          dateJouissance: '2027-04-01',
          envoyeLe: expect.any(String),
        }),
      ],
    });
    expect(await depot.vider()).toBe(2);
    expect(await depot.parVersement()).toEqual({});
  });
});
