import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { depotDecisions, depotVirements } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { migrate } from '../src/migrate.js';
import { BIC_DEMO, IBAN_DEMO } from '../src/kafka/decisions.js';
import { ANOMALIES, creerReceptionVirements } from '../src/kafka/virements.js';

// US-15 : virements reçus par la SCPI simulée et rapprochés de ses acceptations, dans sa
// base (PostgreSQL 16 jetable, migrations comprises), Kafka remplacé par un faux envoi.
// Docker requis.
const TOPIC_PAIEMENT = 'scpi.souscription.paiement.v1';
const REFERENCE = 'SIP-COME-20261113-4HX8QA';

describe('virements reçus (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  const publier = vi.fn().mockResolvedValue(undefined);
  let reception: ReturnType<typeof creerReceptionVirements>;

  const virement = (idMessage: string, champs: Record<string, unknown> = {}) =>
    JSON.stringify({
      idMessage,
      ibanBeneficiaire: IBAN_DEMO,
      bicBeneficiaire: BIC_DEMO,
      montant: 3000,
      libelle: `Souscription ${REFERENCE}`,
      dateExecution: '2026-11-24',
      ...champs,
    });

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    const db = createDb(pool);
    reception = creerReceptionVirements(
      publier,
      TOPIC_PAIEMENT,
      depotVirements(db),
      depotDecisions(db),
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    publier.mockClear();
    await pool.query('truncate decision_envoyee, virement_recu');
    await depotDecisions(createDb(pool)).enregistrer(
      {
        idMessage: 'd-1',
        idDossier: 'BS-2026-001015',
        decision: 'ACCEPTEE',
        referenceVirement: REFERENCE,
      },
      { codeScpi: 'COME', montant: 3000, delaiJouissance: 5 },
    );
  });

  it('virement conforme : rapproché, paiement envoyé, gardé en base', async () => {
    await reception.recevoir(virement('v-1'), '0-1');
    expect(publier).toHaveBeenCalledWith(
      TOPIC_PAIEMENT,
      'BS-2026-001015',
      expect.objectContaining({
        referenceVirement: REFERENCE,
        datePaiement: '2026-11-24',
        dateJouissance: '2027-05-01',
      }),
    );
    expect(await reception.liste()).toEqual([
      {
        idMessage: 'v-1',
        iban: IBAN_DEMO,
        bic: BIC_DEMO,
        montant: 3000,
        libelle: `Souscription ${REFERENCE}`,
        dateVirement: '2026-11-24',
        statut: 'rapproche',
        motifAnomalie: null,
        idDossier: 'BS-2026-001015',
        referenceVirement: REFERENCE,
        dateJouissance: '2027-05-01',
        recuLe: expect.any(String),
      },
    ]);
  });

  it('second virement de la même référence : anomalie « déjà payé »', async () => {
    await reception.recevoir(virement('v-1'), '0-1');
    await reception.recevoir(virement('v-2'), '0-2');
    expect(publier).toHaveBeenCalledOnce();
    expect((await reception.liste())[0]).toMatchObject({
      idMessage: 'v-2',
      statut: 'anomalie',
      motifAnomalie: ANOMALIES.dejaPaye,
    });
  });

  it('relu après un redémarrage : traité une seule fois', async () => {
    await reception.recevoir(virement('v-1'), '0-1');
    expect(await reception.recevoir(virement('v-1'), '0-1')).toBeNull();
    expect(publier).toHaveBeenCalledOnce();
    expect(await reception.liste()).toHaveLength(1);
  });

  it('remise à zéro : virements et décisions effacés', async () => {
    await reception.recevoir(virement('v-1'), '0-1');
    const db = createDb(pool);
    expect(await depotVirements(db).vider()).toBe(1);
    expect(await depotDecisions(db).vider()).toBe(1);
    expect(await reception.liste()).toEqual([]);
    expect(await depotDecisions(db).parDossier()).toEqual({});
  });

  it('référence inconnue : anomalie, rien envoyé', async () => {
    await reception.recevoir(virement('v-3', { libelle: 'SIP-XXXX-20261101-AAAAAA' }), '0-3');
    expect(publier).not.toHaveBeenCalled();
    expect((await reception.liste())[0]).toMatchObject({
      statut: 'anomalie',
      motifAnomalie: ANOMALIES.referenceInconnue,
      referenceVirement: 'SIP-XXXX-20261101-AAAAAA',
    });
  });
});
