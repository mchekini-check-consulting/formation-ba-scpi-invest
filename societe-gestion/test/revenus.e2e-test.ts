import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { depotPrelevements, depotRevenus, depotVirements } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';
import type { MessageDistribution } from '../src/kafka/revenus.js';

// US-18 : registre des placements (virements rapprochés, prélèvements effectués) et
// revenus versés par la SCPI simulée, dans sa base (PostgreSQL 16 jetable). Docker requis.
describe('revenus versés et registre des placements (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let db: ReturnType<typeof createDb>;

  const revenu = (champs: Partial<MessageDistribution> = {}): MessageDistribution => ({
    idMessage: 'r-1',
    referencePaiement: 'PRL-TREU-20261205-4HX8QA',
    codeSCPI: 'TREU',
    periodeDebut: '2026-10',
    periodeFin: '2026-12',
    montantParPart: 2.5,
    nombreParts: 1,
    moisEnJouissance: 3,
    montant: 2.5,
    dateVersement: '2027-01-15',
    ...champs,
  });

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    db = createDb(pool);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    await pool.query('truncate revenu_envoye, prelevement_envoye, virement_recu');
  });

  it('revenus : une fois par placement et période, dernier, liste, remise à zéro', async () => {
    const depot = depotRevenus(db);
    expect(await depot.dernier()).toBeNull();
    await depot.enregistrer(revenu());
    await depot.enregistrer(revenu({ idMessage: 'r-2' })); // même placement, même période
    await depot.enregistrer(
      revenu({ idMessage: 'r-3', periodeDebut: '2027-01', periodeFin: '2027-03' }),
    );
    expect(await depot.dejaVerses('TREU')).toEqual(
      expect.arrayContaining([
        {
          referencePaiement: 'PRL-TREU-20261205-4HX8QA',
          periodeDebut: '2026-10',
          periodeFin: '2026-12',
        },
        {
          referencePaiement: 'PRL-TREU-20261205-4HX8QA',
          periodeDebut: '2027-01',
          periodeFin: '2027-03',
        },
      ]),
    );
    expect(await depot.dejaVerses('COME')).toEqual([]);
    expect(await depot.dernier()).toEqual(
      revenu({ idMessage: 'r-3', periodeDebut: '2027-01', periodeFin: '2027-03' }),
    );
    expect(await depot.liste()).toEqual([
      expect.objectContaining({ idMessage: 'r-3', periodeDebut: '2027-01', montant: 2.5 }),
      expect.objectContaining({ idMessage: 'r-1', codeScpi: 'TREU', envoyeLe: expect.any(String) }),
    ]);
    expect(await depot.vider()).toBe(2);
  });

  it('registre : virements rapprochés et prélèvements effectués seulement', async () => {
    const virements = depotVirements(db);
    const commun = {
      iban: null,
      bic: null,
      montant: 3000,
      libelle: 'x',
      dateVirement: '2026-11-24',
    };
    await virements.enregistrer({
      ...commun,
      idMessage: 'v-1',
      statut: 'rapproche',
      motifAnomalie: null,
      idDossier: 'BS-2026-001015',
      referenceVirement: 'SIP-COME-20261113-4HX8QA',
      dateJouissance: '2027-05-01',
    });
    await virements.enregistrer({
      ...commun,
      idMessage: 'v-2',
      statut: 'anomalie',
      motifAnomalie: 'x',
      idDossier: null,
      referenceVirement: null,
      dateJouissance: null,
    });
    expect(await virements.rapproches()).toEqual([
      {
        idDossier: 'BS-2026-001015',
        referenceVirement: 'SIP-COME-20261113-4HX8QA',
        dateJouissance: '2027-05-01',
      },
    ]);

    const prelevements = depotPrelevements(db);
    await prelevements.enregistrer(
      {
        idMessage: 'p-1',
        idVersement: 'V-2002',
        resultat: 'EFFECTUE',
        datePrelevement: '2026-12-05',
        montant: 200,
        referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
        nombreParts: 1,
        prixPart: 200,
        dateJouissance: '2027-05-01',
      },
      'TREU',
    );
    await prelevements.enregistrer(
      {
        idMessage: 'p-2',
        idVersement: 'V-2002',
        resultat: 'REJETE',
        datePrelevement: '2027-03-05',
        montant: 200,
      },
      'TREU',
    );
    expect(await prelevements.effectues()).toEqual([
      {
        idVersement: 'V-2002',
        referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
        codeScpi: 'TREU',
        nombreParts: 1,
        dateJouissance: '2027-05-01',
      },
    ]);
  });
});
