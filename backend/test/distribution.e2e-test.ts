import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { depotDistribution, depotRevenusRecus } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';
import { presenterRevenus } from '../src/portefeuille/revenus-recus.js';
import { creerDistributionService, MOTIFS } from '../src/reception/distribution-service.js';

// US-18 (SCPI-266) sur un PostgreSQL 16 jetable, Kafka remplacé par un faux canal : revenus
// versés par la SCPI pour un dossier ponctuel (référence de virement) et pour un dossier issu
// d'un versement programmé (référence de prélèvement), prorata, nue-propriété refusée,
// doublon, période déjà payée, placement inconnu, et cloisonnement du portefeuille.
// Docker requis.
const TOPIC = 'scpi.revenus.distribution.v1';
const SIP = 'SIP-TREU-20261113-4HX8QA';
const PRL = 'PRL-TREU-20261205-4HX8QA';

describe('revenus versés par la SCPI (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let db: ReturnType<typeof createDb>;
  const publier = vi.fn().mockResolvedValue({ topic: `${TOPIC}.dlq`, partition: 0, offset: '0' });
  let service: ReturnType<typeof creerDistributionService>;

  const dossier = async (
    champs: {
      utilisateur?: string;
      parts?: number;
      type?: string;
      statut?: string;
      sip?: string | null;
      prl?: string | null;
    } = {},
  ) => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into dossier_investissement
         (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, mode, statut,
          reference_virement, reference_prelevement, demande_le)
       values ($1, 1, 'Transitions Europe', $2, 200, $2 * 200, $3, $4, $5, $6, $7,
               '2026-11-26T10:00:00Z') returning id`,
      [
        champs.utilisateur ?? 'u1',
        champs.parts ?? 5,
        champs.type ?? 'pleine_propriete',
        champs.prl ? 'programme' : 'ponctuel',
        champs.statut ?? 'investissement_actif',
        champs.sip === undefined ? SIP : champs.sip,
        champs.prl ?? null,
      ],
    );
    return Number(rows[0].id);
  };
  const verser = (champs: Record<string, unknown> = {}) => {
    const valeur = {
      idMessage: 'r-1',
      referencePaiement: SIP,
      codeSCPI: 'TREU',
      periodeDebut: '2026-10',
      periodeFin: '2026-12',
      montantParPart: 2.5,
      nombreParts: 5,
      moisEnJouissance: 3,
      montant: 12.5, // 5 × 2,50 × 3 ÷ 3
      dateVersement: '2027-01-15',
      ...champs,
    };
    return service.traiter({
      topic: TOPIC,
      cle: String(valeur.referencePaiement),
      valeur: JSON.stringify(valeur),
    });
  };
  const revenus = async () =>
    (
      await pool.query(
        `select dossier_id::int as dossier, utilisateur_id, reference_paiement, periode_debut,
                periode_fin, montant_par_part::float8 as montant_par_part, nombre_parts,
                mois_en_jouissance, montant::float8 as montant, verse_le::text as verse_le
         from revenu_recu order by id`,
      )
    ).rows;
  const motifPublie = () => publier.mock.calls.at(-1)?.[2]?.motif;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    db = createDb(pool);
    service = creerDistributionService(depotDistribution(db), { publier }, captureLogs().log);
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

  it('dossier ponctuel (référence de virement) : revenus enregistrés', async () => {
    const id = await dossier();
    expect(await verser()).toBe('traite');
    expect(await revenus()).toEqual([
      {
        dossier: id,
        utilisateur_id: 'u1',
        reference_paiement: SIP,
        periode_debut: '2026-10',
        periode_fin: '2026-12',
        montant_par_part: 2.5,
        nombre_parts: 5,
        mois_en_jouissance: 3,
        montant: 12.5,
        verse_le: '2027-01-15',
      },
    ]);
    expect(publier).not.toHaveBeenCalled();
  });

  it('dossier de versement programmé (référence de prélèvement), prorata 1 mois sur 3', async () => {
    const id = await dossier({ sip: null, prl: PRL, parts: 1 });
    expect(
      await verser({ referencePaiement: PRL, nombreParts: 1, moisEnJouissance: 1, montant: 0.83 }),
    ).toBe('traite');
    expect(await revenus()).toEqual([
      expect.objectContaining({ dossier: id, reference_paiement: PRL, montant: 0.83 }),
    ]);
  });

  it('usufruit : revenus versés', async () => {
    await dossier({ type: 'usufruit' });
    expect(await verser()).toBe('traite');
  });

  it.each([
    [{ type: 'nue_propriete' }, {}, MOTIFS.nuePropriete],
    [{ statut: 'acceptee_attente_paiement' }, {}, MOTIFS.statutIncompatible],
    [{}, { nombreParts: 4, montant: 10 }, MOTIFS.partsDifferentes],
    [{}, { referencePaiement: 'SIP-TREU-20261113-5JK9RB' }, MOTIFS.placementInconnu],
  ])('dossier %j, message %j : topic d’erreur, rien enregistré', async (d, m, motif) => {
    await dossier(d);
    expect(await verser(m)).toBe('rejete');
    expect(motifPublie()).toBe(motif);
    expect(await revenus()).toEqual([]);
    expect((await pool.query('select 1 from message_recu')).rowCount).toBe(0);
  });

  it('doublon : ignoré ; même période sous un autre idMessage : topic d’erreur', async () => {
    await dossier();
    expect(await verser()).toBe('traite');
    expect(await verser()).toBe('doublon');
    expect(await verser({ idMessage: 'r-2' })).toBe('rejete');
    expect(motifPublie()).toBe(MOTIFS.periodeDejaVersee);
    // Période qui recoupe la première (décembre déjà payé) : topic d'erreur
    expect(await verser({ idMessage: 'r-4', periodeDebut: '2026-12', periodeFin: '2027-02' })).toBe(
      'rejete',
    );
    expect(motifPublie()).toBe(MOTIFS.periodeDejaVersee);
    expect(await verser({ idMessage: 'r-3', periodeDebut: '2027-01', periodeFin: '2027-03' })).toBe(
      'traite',
    );
    expect(await revenus()).toHaveLength(2);
  });

  it('portefeuille : chacun ne voit que ses revenus', async () => {
    await dossier();
    await dossier({ utilisateur: 'u2', sip: 'SIP-TREU-20261113-5JK9RB' });
    await verser();
    await verser({ idMessage: 'r-2', referencePaiement: 'SIP-TREU-20261113-5JK9RB' });

    const depot = depotRevenusRecus(db);
    const u1 = presenterRevenus(await depot.revenus('u1'));
    expect(u1.total).toBe(12.5);
    expect(u1.revenus).toEqual([
      expect.objectContaining({
        scpiNom: 'Transitions Europe',
        numeroDossier: expect.stringMatching(/^BS-2026-\d{6}$/),
        periodeDebut: '2026-10',
        periodeFin: '2026-12',
        nombreParts: 5,
        montant: 12.5,
        verseLe: '2027-01-15',
      }),
    ]);
    expect(await depot.revenus('u3')).toEqual([]);
    expect((await depot.revenus('u2')).map((r) => r.montant)).toEqual([12.5]);
  });
});
