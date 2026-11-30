import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { depotDecision } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';
import {
  creerDecisionService,
  MOTIF_NON_COMMUNIQUE,
  MOTIFS,
} from '../src/reception/decision-service.js';

// US-14 (SCPI-262) sur un PostgreSQL 16 jetable, Kafka remplacé par un faux canal : les
// scénarios du ticket, plus le doublon et la référence déjà prise. Docker requis.
const TOPIC = 'scpi.souscription.decision.v1';
const IBAN = 'FR7630006000011234567890189';
const BIC = 'AGRIFRPPXXX';

describe('décision de la SCPI (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  const publier = vi.fn().mockResolvedValue({ topic: `${TOPIC}.dlq`, partition: 0, offset: '0' });
  let service: ReturnType<typeof creerDecisionService>;
  let scpiComete: number;

  const dossier = async (statut: string, scpiId = scpiComete) => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into dossier_investissement
         (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, statut)
       values ('u1', $1, 'Comète', 12, 250, 3000, 'pleine_propriete', $2) returning id`,
      [scpiId, statut],
    );
    return Number(rows[0].id);
  };
  const lire = async (id: number) =>
    (
      await pool.query<{
        statut: string;
        iban_paiement: string | null;
        bic_paiement: string | null;
        reference_virement: string | null;
        motif_refus: string | null;
      }>(
        `select statut, iban_paiement, bic_paiement, reference_virement, motif_refus
         from dossier_investissement where id = $1`,
        [id],
      )
    ).rows[0];
  const numero = (id: number) => `BS-2026-${String(id).padStart(6, '0')}`;
  const decision = (idMessage: string, id: number, champs: Record<string, unknown>) =>
    service.traiter({
      topic: TOPIC,
      cle: numero(id),
      valeur: JSON.stringify({ idMessage, idDossier: numero(id), ...champs }),
    });
  const accepter = (idMessage: string, id: number) =>
    decision(idMessage, id, { decision: 'ACCEPTEE', iban: IBAN, bic: BIC });

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    // Le 13/11/2026 à midi (Paris)
    service = creerDecisionService(
      depotDecision(createDb(pool)),
      { publier },
      captureLogs().log,
      () => new Date('2026-11-13T11:00:00Z'),
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  beforeEach(async () => {
    publier.mockClear();
    // cascade : tables rattachées au catalogue (vides dans ce test)
    await pool.query('truncate dossier_investissement, message_recu, scpi_catalog cascade');
    const { rows } = await pool.query<{ id: number }>(
      `insert into scpi_catalog (nom, code) values ('Comète', 'COME') returning id`,
    );
    scpiComete = rows[0].id;
  });

  it('acceptation : « Acceptée, en attente de paiement », IBAN, BIC et référence', async () => {
    const id = await dossier('demande_recue');
    expect(await accepter('m-1', id)).toBe('traite');
    const lu = await lire(id);
    expect(lu).toMatchObject({
      statut: 'acceptee_attente_paiement',
      iban_paiement: IBAN,
      bic_paiement: BIC,
      motif_refus: null,
    });
    expect(lu.reference_virement).toMatch(/^SIP-COME-20261113-[2-9A-HJ-NP-Z]{6}$/);
  });

  it('acceptation d’un dossier « Demande envoyée » (accusé pas encore arrivé)', async () => {
    const id = await dossier('demande_envoyee');
    expect(await accepter('m-1', id)).toBe('traite');
    expect((await lire(id)).statut).toBe('acceptee_attente_paiement');
  });

  it('refus avec motif : « Refusée » avec ce motif', async () => {
    const id = await dossier('demande_recue');
    expect(
      await decision('m-2', id, { decision: 'REFUSEE', libelleMotif: 'Dossier KYC incomplet' }),
    ).toBe('traite');
    expect(await lire(id)).toMatchObject({
      statut: 'refusee',
      motif_refus: 'Dossier KYC incomplet',
      reference_virement: null,
    });
  });

  it('refus sans motif : « Motif non communiqué par la SCPI »', async () => {
    const id = await dossier('demande_recue');
    expect(await decision('m-3', id, { decision: 'REFUSEE' })).toBe('traite');
    expect((await lire(id)).motif_refus).toBe(MOTIF_NON_COMMUNIQUE);
  });

  it('seconde décision : dossier inchangé, message sur le topic d’erreur', async () => {
    const id = await dossier('demande_recue');
    await decision('m-4', id, { decision: 'REFUSEE', libelleMotif: 'Dossier KYC incomplet' });
    expect(await accepter('m-5', id)).toBe('rejete');
    expect(await lire(id)).toMatchObject({ statut: 'refusee', iban_paiement: null });
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      numero(id),
      expect.objectContaining({ motif: MOTIFS.dejaDecide }),
    );
    // idMessage rejeté non retenu
    const { rows } = await pool.query('select id_message from message_recu order by id_message');
    expect(rows).toEqual([{ id_message: 'm-4' }]);
  });

  it('doublon d’une décision appliquée : ignoré, pas de topic d’erreur', async () => {
    const id = await dossier('demande_recue');
    await accepter('m-6', id);
    const avant = await lire(id);
    expect(await accepter('m-6', id)).toBe('doublon');
    expect(await lire(id)).toEqual(avant);
    expect(publier).not.toHaveBeenCalled();
  });

  it('dossier inconnu : message sur le topic d’erreur', async () => {
    expect(await accepter('m-7', 9999)).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      'BS-2026-009999',
      expect.objectContaining({ motif: MOTIFS.dossierInconnu }),
    );
  });

  it('SCPI sans code : acceptation rejetée, dossier inchangé', async () => {
    const id = await dossier('demande_recue', 424242);
    expect(await accepter('m-8', id)).toBe('rejete');
    expect((await lire(id)).statut).toBe('demande_recue');
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      numero(id),
      expect.objectContaining({ motif: MOTIFS.codeScpi }),
    );
  });

  it('référence déjà prise : une autre est tirée', async () => {
    const pris = await dossier('acceptee_attente_paiement');
    await pool.query(`update dossier_investissement set reference_virement = $1 where id = $2`, [
      'SIP-COME-20261113-AAAAAA',
      pris,
    ]);
    const id = await dossier('demande_recue');
    const tirages = ['SIP-COME-20261113-AAAAAA', 'SIP-COME-20261113-BBBBBB'];
    const enregistrer = depotDecision(createDb(pool)).enregistrer;
    expect(
      await enregistrer(
        { idMessage: 'm-9', idDossier: id, decision: 'ACCEPTEE', iban: IBAN, bic: BIC },
        TOPIC,
        () => tirages.shift() ?? 'fin',
      ),
    ).toBe('acceptee');
    expect((await lire(id)).reference_virement).toBe('SIP-COME-20261113-BBBBBB');
  });

  it('aucune référence libre après 5 tirages : erreur, rien enregistré', async () => {
    const pris = await dossier('acceptee_attente_paiement');
    await pool.query(`update dossier_investissement set reference_virement = 'X' where id = $1`, [
      pris,
    ]);
    const id = await dossier('demande_recue');
    await expect(
      depotDecision(createDb(pool)).enregistrer(
        { idMessage: 'm-10', idDossier: id, decision: 'ACCEPTEE', iban: IBAN, bic: BIC },
        TOPIC,
        () => 'X',
      ),
    ).rejects.toThrow('aucune référence libre');
    expect((await lire(id)).statut).toBe('demande_recue');
  });
});
