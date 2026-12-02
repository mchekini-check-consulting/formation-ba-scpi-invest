import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { depotPaiement } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';
import { creerPaiementService, MOTIFS } from '../src/reception/paiement-service.js';

// US-15 (SCPI-263) sur un PostgreSQL 16 jetable, Kafka remplacé par un faux canal : les
// scénarios du ticket, plus le doublon et le dossier à un autre statut. Docker requis.
const TOPIC = 'scpi.souscription.paiement.v1';
const REFERENCE = 'SIP-COME-20261113-4HX8QA';

describe('paiement reçu par la SCPI (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  const publier = vi.fn().mockResolvedValue({ topic: `${TOPIC}.dlq`, partition: 0, offset: '0' });
  let service: ReturnType<typeof creerPaiementService>;

  const dossier = async (statut: string, reference: string | null = REFERENCE) => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into dossier_investissement
         (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, statut,
          reference_virement)
       values ('u1', 1, 'Comète', 12, 250, 3000, 'pleine_propriete', $1, $2) returning id`,
      [statut, reference],
    );
    return Number(rows[0].id);
  };
  const lire = async (id: number) =>
    (
      await pool.query<{
        statut: string;
        paiement_le: string | null;
        jouissance_le: string | null;
      }>(
        `select statut,
                to_char(paiement_le at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') as paiement_le,
                jouissance_le::text as jouissance_le
         from dossier_investissement where id = $1`,
        [id],
      )
    ).rows[0];
  const payer = (idMessage: string, referenceVirement = REFERENCE) =>
    service.traiter({
      topic: TOPIC,
      cle: 'BS-2026-001015',
      valeur: JSON.stringify({
        idMessage,
        idDossier: 'BS-2026-001015',
        referenceVirement,
        montant: 3000,
        datePaiement: '2026-11-24',
        dateJouissance: '2027-05-01',
      }),
    });

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    service = creerPaiementService(depotPaiement(createDb(pool)), { publier }, captureLogs().log);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    publier.mockClear();
    await pool.query(
      'truncate revenu_recu, versement_programme, dossier_investissement, message_recu',
    );
  });

  // Scénario « paiement reçu »
  it('paiement reçu : « Paiement reçu, investissement actif » avec les deux dates', async () => {
    const id = await dossier('acceptee_attente_paiement');
    expect(await payer('p-1')).toBe('traite');
    expect(await lire(id)).toEqual({
      statut: 'investissement_actif',
      paiement_le: '2026-11-24 00:00',
      jouissance_le: '2027-05-01',
    });
    expect(publier).not.toHaveBeenCalled();
  });

  // Scénario « référence inconnue »
  it('référence inconnue : message sur le topic d’erreur', async () => {
    await dossier('acceptee_attente_paiement');
    expect(await payer('p-2', 'SIP-XXXX-20261101-AAAAAA')).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      'BS-2026-001015',
      expect.objectContaining({ motif: MOTIFS.referenceInconnue }),
    );
  });

  it('dossier à un autre statut : inchangé, message sur le topic d’erreur', async () => {
    const id = await dossier('refusee');
    expect(await payer('p-3')).toBe('rejete');
    expect(await lire(id)).toEqual({ statut: 'refusee', paiement_le: null, jouissance_le: null });
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      'BS-2026-001015',
      expect.objectContaining({ motif: MOTIFS.statutIncompatible }),
    );
    const { rows } = await pool.query('select id_message from message_recu');
    expect(rows).toEqual([]);
  });

  it('doublon d’un paiement appliqué : ignoré, pas de topic d’erreur', async () => {
    const id = await dossier('acceptee_attente_paiement');
    await payer('p-4');
    const avant = await lire(id);
    expect(await payer('p-4')).toBe('doublon');
    expect(await lire(id)).toEqual(avant);
    expect(publier).not.toHaveBeenCalled();
  });

  it('second paiement (autre idMessage) d’un dossier déjà actif : topic d’erreur', async () => {
    await dossier('acceptee_attente_paiement');
    await payer('p-5');
    expect(await payer('p-6')).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      'BS-2026-001015',
      expect.objectContaining({ motif: MOTIFS.statutIncompatible }),
    );
  });
});
