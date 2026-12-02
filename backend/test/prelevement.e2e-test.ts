import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { depotPortefeuille, depotPrelevement } from '../src/db/depots.js';
import { createDb, createPool } from '../src/db/index.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';
import { creerPrelevementService, MOTIFS } from '../src/reception/prelevement-service.js';

// US-18 (SCPI-266) sur un PostgreSQL 16 jetable, Kafka remplacé par un faux canal : les 4
// scénarios de la story (effectué, rejeté, versement inconnu, doublon), plus la fin de mois.
// Docker requis.
const TOPIC = 'scpi.versement-programme.prelevement.v1';
const REFERENCE = 'PRL-TREU-20261205-4HX8QA';

describe('résultat d’un prélèvement de versement programmé (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  const publier = vi.fn().mockResolvedValue({ topic: `${TOPIC}.dlq`, partition: 0, offset: '0' });
  let service: ReturnType<typeof creerPrelevementService>;
  let db: ReturnType<typeof createDb>;

  // « Étant donné mon versement V-2002 de 1 part (200 €) tous les 3 mois sur « Transitions
  // Europe », cumul versé 400 € »
  const versement = async (premier = '2026-06-05', prochaine = '2026-12-05', intervalle = 3) => {
    await pool.query(
      `insert into versement_programme
         (id, utilisateur_id, scpi_id, scpi_nom, parcours, nombre_parts, prix_part, montant,
          intervalle_mois, premier_prelevement_le, prochaine_echeance_le, iban, mandat_accepte_le,
          cumul_verse)
       values (2002, 'u1', 1, 'Transitions Europe', 'deja_porteur', 1, 200, 200, $3, $1, $2,
               'FR7630006000011234567890189', now(), 400)`,
      [premier, prochaine, intervalle],
    );
  };
  const lireVersement = async () =>
    (
      await pool.query<{
        cumul: number;
        prochaine: string;
        statut: string;
        dernier_le: string | null;
        dernier_resultat: string | null;
        dernier_motif: string | null;
      }>(
        `select cumul_verse::float8 as cumul, prochaine_echeance_le::text as prochaine, statut,
                dernier_prelevement_le::text as dernier_le,
                dernier_prelevement_resultat::text as dernier_resultat,
                dernier_prelevement_motif as dernier_motif
         from versement_programme where id = 2002`,
      )
    ).rows[0];
  const dossiers = async () =>
    (
      await pool.query(
        `select utilisateur_id, scpi_nom, nombre_parts, prix_part::float8 as prix_part,
                montant::float8 as montant, type::text, mode::text, statut::text,
                to_char(paiement_le at time zone 'Europe/Paris', 'YYYY-MM-DD') as paiement_le,
                jouissance_le::text as jouissance_le, reference_prelevement
         from dossier_investissement order by id`,
      )
    ).rows;
  const envoyer = (message: Record<string, unknown>) =>
    service.traiter({ topic: TOPIC, cle: 'V-2002', valeur: JSON.stringify(message) });
  const effectue = (idMessage = 'm-1', reference = REFERENCE) => ({
    idMessage,
    idVersement: 'V-2002',
    referencePrelevement: reference,
    resultat: 'EFFECTUE',
    datePrelevement: '2026-12-05',
    montant: 200,
    nombreParts: 1,
    prixPart: 200,
    dateJouissance: '2027-05-01',
  });

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    db = createDb(pool);
    service = creerPrelevementService(depotPrelevement(db), { publier }, captureLogs().log);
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

  // Scénario « prélèvement effectué »
  it('effectué : dossier actif de 1 part, cumul 600 €, échéance au 05/03/2027', async () => {
    await versement();
    expect(await envoyer(effectue())).toBe('traite');

    expect(await dossiers()).toEqual([
      {
        utilisateur_id: 'u1',
        scpi_nom: 'Transitions Europe',
        nombre_parts: 1,
        prix_part: 200,
        montant: 200,
        type: 'pleine_propriete',
        mode: 'programme',
        statut: 'investissement_actif',
        paiement_le: '2026-12-05',
        jouissance_le: '2027-05-01',
        reference_prelevement: REFERENCE,
      },
    ]);
    expect(await lireVersement()).toEqual({
      cumul: 600,
      prochaine: '2027-03-05',
      statut: 'actif',
      dernier_le: '2026-12-05',
      dernier_resultat: 'effectue',
      dernier_motif: null,
    });
    // « Et ce dossier apparaît dans mon portefeuille »
    const portefeuille = await depotPortefeuille(db).investissements('u1');
    expect(portefeuille).toEqual([
      expect.objectContaining({
        scpiNom: 'Transitions Europe',
        mode: 'programme',
        statut: 'investissement_actif',
        nombreParts: 1,
        jouissanceLe: '2027-05-01',
      }),
    ]);
    expect(publier).not.toHaveBeenCalled();
  });

  // Scénario « prélèvement rejeté »
  it('rejeté : aucun dossier, cumul 400 €, toujours actif, rejet et motif enregistrés', async () => {
    await versement();
    const message = {
      idMessage: 'm-2',
      idVersement: 'V-2002',
      resultat: 'REJETE',
      datePrelevement: '2026-12-05',
      montant: 200,
      libelleMotif: 'Provision insuffisante',
    };
    expect(await envoyer(message)).toBe('traite');

    expect(await dossiers()).toEqual([]);
    expect(await lireVersement()).toEqual({
      cumul: 400,
      prochaine: '2027-03-05',
      statut: 'actif',
      dernier_le: '2026-12-05',
      dernier_resultat: 'rejete',
      dernier_motif: 'Provision insuffisante',
    });
  });

  it('effectué après un rejet : le motif du rejet est effacé', async () => {
    await versement();
    await envoyer({
      idMessage: 'm-2',
      idVersement: 'V-2002',
      resultat: 'REJETE',
      datePrelevement: '2026-12-05',
      montant: 200,
    });
    expect(await lireVersement()).toMatchObject({
      dernier_motif: 'Motif non communiqué par la SCPI',
    });
    await envoyer({ ...effectue('m-3'), datePrelevement: '2027-03-05' });
    expect(await lireVersement()).toMatchObject({
      cumul: 600,
      prochaine: '2027-06-05',
      dernier_resultat: 'effectue',
      dernier_motif: null,
    });
  });

  // Scénario « versement inconnu »
  it('versement inconnu : topic d’erreur, rien de modifié', async () => {
    expect(await envoyer({ ...effectue(), idVersement: 'V-9999' })).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      'V-2002',
      expect.objectContaining({ motif: MOTIFS.versementInconnu }),
    );
    expect(await dossiers()).toEqual([]);
    expect((await pool.query('select * from message_recu')).rowCount).toBe(0);
  });

  // Scénario « doublon »
  it('doublon : aucun second dossier, cumul compté une fois', async () => {
    await versement();
    expect(await envoyer(effectue())).toBe('traite');
    expect(await envoyer(effectue())).toBe('doublon');
    expect(await dossiers()).toHaveLength(1);
    expect(await lireVersement()).toMatchObject({ cumul: 600, prochaine: '2027-03-05' });
    expect(publier).not.toHaveBeenCalled();
  });

  it('référence déjà attribuée (autre idMessage) : topic d’erreur, rien de modifié', async () => {
    await versement();
    await envoyer(effectue('m-1'));
    expect(await envoyer(effectue('m-9'))).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(
      `${TOPIC}.dlq`,
      'V-2002',
      expect.objectContaining({ motif: MOTIFS.referenceDejaUtilisee }),
    );
    expect(await dossiers()).toHaveLength(1);
    expect(await lireVersement()).toMatchObject({ cumul: 600, prochaine: '2027-03-05' });
    expect((await pool.query(`select 1 from message_recu where id_message = 'm-9'`)).rowCount).toBe(
      0,
    );
  });

  it('fin de mois : 31/01 tous les mois -> 28/02 puis 31/03', async () => {
    await versement('2027-01-31', '2027-01-31', 1);
    await envoyer({
      ...effectue('m-1'),
      datePrelevement: '2027-01-31',
      dateJouissance: '2027-06-01',
    });
    expect(await lireVersement()).toMatchObject({ prochaine: '2027-02-28' });
    await envoyer({
      ...effectue('m-2', 'PRL-TREU-20270228-5JK9RB'),
      datePrelevement: '2027-02-28',
      dateJouissance: '2027-07-01',
    });
    expect(await lireVersement()).toMatchObject({ prochaine: '2027-03-31', cumul: 800 });
  });
});
