import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { toNodeHandler } from 'better-auth/node';
import { sql } from 'drizzle-orm';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { creerAuth, fournisseurBetterAuth } from '../src/auth/better-auth.js';
import { routesComptes } from '../src/comptes/routes.js';
import { creerCompteService } from '../src/comptes/service.js';
import {
  depotAcceptationsCgu,
  depotDonneesTest,
  depotTentativesConnexion,
  depotTransmissionVersements,
  depotVersements,
  secretDesSessions,
} from '../src/db/depots.js';
import { createDb, createPool, type Db } from '../src/db/index.js';
import type { CanalKafka } from '../src/kafka/producteur.js';
import { captureLogs } from '../src/logging/capture.js';
import { migrate } from '../src/migrate.js';
import type { MessageMandat } from '../src/versements/message.js';
import { routesVersements } from '../src/versements/routes.js';
import { creerVersementsService } from '../src/versements/service.js';
import { creerTransmissionVersementsService } from '../src/versements/transmission.js';

// Versements programmés (US-17, SCPI-265) câblés comme dans server.ts, sur un PostgreSQL 16
// jetable : contexte (détention, SCPI proposant le versement), création dans les deux
// parcours, transmission du mandat une seule fois, remise à zéro. Docker requis.
const TOPIC = 'scpi.versement-programme.mandat.v1';
const IBAN = 'FR7630006000011234567890189';

describe('versements programmés (e2e)', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let db: Db;
  let app: Express;
  let lignes: Record<string, unknown>[];
  let iroko: number;
  let transitions: number;
  let comete: number;
  // 17/11/2026 (critère d'acceptation)
  const MAINTENANT = new Date('2026-11-17T11:00:00Z');

  const creerCompte = async (email: string) => {
    const motDePasse = 'Tr0pBien!Choisi';
    const compte = await request(app)
      .post('/comptes')
      .send({ email, motDePasse, confirmation: motDePasse, cguAcceptees: true })
      .expect(201);
    const id = compte.body.utilisateur.id as string;
    await pool.query(
      `insert into kyc (utilisateur_id, statut, valide_le, reponses)
       values ($1, 'complete', now(), '{"nom": "Martin", "prenom": "Claire", "ville": "Paris"}')`,
      [id],
    );
    // AN-01 : profil investisseur validé, exigé pour programmer un versement
    await pool.query(
      `insert into profil_investisseur (utilisateur_id, profil, score, reponses, version_questionnaire, valide_le)
       values ($1, 'Équilibré', 42, '{}', 'v1', now())`,
      [id],
    );
    return { jeton: `Bearer ${compte.body.jeton}`, id };
  };

  const scpi = async (nom: string, code: string | null, prix: number, min: number, vp: boolean) => {
    const { rows } = await pool.query<{ id: number }>(
      `insert into scpi_catalog (nom, gerant, code, minimum_souscription, versement_programme)
       values ($1, 'Gérant', $2, $3, $4) returning id`,
      [nom, code, min, vp],
    );
    await pool.query('insert into scpi_prix_part (prix, annee, scpi_id) values ($1, 2026, $2)', [
      prix,
      rows[0].id,
    ]);
    return rows[0].id;
  };

  const saisie = (scpiId: number, autre: Record<string, unknown> = {}) => ({
    scpiId,
    parcours: 'deja_porteur',
    nombreParts: 1,
    intervalleMois: 3,
    datePremierPrelevement: '2026-12-05',
    iban: IBAN,
    mandatAccepte: true,
    ...autre,
  });

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16').start();
    pool = createPool(postgres.getConnectionUri());
    await migrate(pool);
    db = createDb(pool);
    const capture = captureLogs();
    lignes = capture.lignes;
    const auth = creerAuth(db, await secretDesSessions(db, ''), capture.log);
    const fournisseur = fournisseurBetterAuth(auth);
    app = createApp(() => db.execute(sql`select 1`), capture.log, {
      auth: toNodeHandler(auth),
      routeurs: [
        routesComptes(
          creerCompteService(fournisseur, {
            cgu: depotAcceptationsCgu(db),
            tentatives: depotTentativesConnexion(db),
          }),
          fournisseur,
        ),
        routesVersements(
          creerVersementsService(depotVersements(db), () => MAINTENANT),
          fournisseur,
        ),
      ],
    });
    iroko = await scpi('Iroko Zen', 'IRZE', 202, 202, true);
    transitions = await scpi('Transitions Europe', 'TREU', 200, 1000, true);
    comete = await scpi('Comète', null, 250, 1000, false);
  });

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  it('contexte : détention propre à chaque investisseur, indicateur du référentiel', async () => {
    const claire = await creerCompte('claire@exemple.fr');
    const paul = await creerCompte('paul@exemple.fr');
    await pool.query(
      `insert into dossier_investissement
         (utilisateur_id, scpi_id, scpi_nom, nombre_parts, prix_part, montant, type, statut)
       values ($1, $2, 'Iroko Zen', 5, 202, 1010, 'pleine_propriete', 'investissement_actif'),
              ($1, $3, 'Transitions Europe', 5, 200, 1000, 'pleine_propriete', 'demande_envoyee')`,
      [claire.id, iroko, transitions],
    );

    const lu = await request(app)
      .get('/versements/contexte')
      .set('Authorization', claire.jeton)
      .expect(200);
    expect(lu.body).toEqual({
      datePremierPrelevementMin: '2026-11-24',
      scpis: [
        {
          id: comete,
          nom: 'Comète',
          prixPart: 250,
          minimum: 1000,
          versementProgramme: false,
          detientDesParts: false,
        },
        {
          id: iroko,
          nom: 'Iroko Zen',
          prixPart: 202,
          minimum: 202,
          versementProgramme: true,
          detientDesParts: true,
        },
        // dossier pas encore actif : pas encore porteur
        {
          id: transitions,
          nom: 'Transitions Europe',
          prixPart: 200,
          minimum: 1000,
          versementProgramme: true,
          detientDesParts: false,
        },
      ],
    });
    const autre = await request(app)
      .get('/versements/contexte')
      .set('Authorization', paul.jeton)
      .expect(200);
    expect(autre.body.scpis.every((s: { detientDesParts: boolean }) => !s.detientDesParts)).toBe(
      true,
    );
  });

  it('déjà porteur : versement « Actif » enregistré, IBAN absent des logs', async () => {
    const { jeton, id } = await creerCompte('jean@exemple.fr');
    const cree = await request(app)
      .post('/versements')
      .set('Authorization', jeton)
      .send(saisie(iroko))
      .expect(201);
    expect(cree.body).toMatchObject({
      numero: `V-${cree.body.id}`,
      montant: 202,
      statut: 'actif',
      echeances: ['2026-12-05', '2027-03-05', '2027-06-05'],
      dossierInitial: null,
    });
    const { rows } = await pool.query(
      `select utilisateur_id, parcours, montant::float8 as montant, intervalle_mois,
              prochaine_echeance_le::text as prochaine, iban, cumul_verse::float8 as cumul,
              statut, dossier_initial_id, mandat_accepte_le is not null as mandat
       from versement_programme where id = $1`,
      [cree.body.id],
    );
    expect(rows[0]).toEqual({
      utilisateur_id: id,
      parcours: 'deja_porteur',
      montant: 202,
      intervalle_mois: 3,
      prochaine: '2026-12-05',
      iban: IBAN,
      cumul: 0,
      statut: 'actif',
      dossier_initial_id: null,
      mandat: true,
    });
    expect(JSON.stringify(lignes)).not.toContain(IBAN);
  });

  it('première souscription : dossier initial « Demande envoyée » et versement liés', async () => {
    const { jeton } = await creerCompte('lea@exemple.fr');
    const cree = await request(app)
      .post('/versements')
      .set('Authorization', jeton)
      .send(
        saisie(transitions, {
          parcours: 'premiere_souscription',
          partsInitiales: 5,
          intervalleMois: 1,
        }),
      )
      .expect(201);
    expect(cree.body).toMatchObject({
      montant: 200,
      dossierInitial: { nombreParts: 5, montant: 1000 },
    });

    const { rows } = await pool.query(
      `select d.statut, d.mode, d.type, d.montant::float8 as montant
       from versement_programme v join dossier_investissement d on d.id = v.dossier_initial_id
       where v.id = $1`,
      [cree.body.id],
    );
    expect(rows[0]).toEqual({
      statut: 'demande_envoyee',
      mode: 'ponctuel',
      type: 'pleine_propriete',
      montant: 1000,
    });
  });

  it('refus : minimum initial, SCPI sans versement ; rien n’est créé', async () => {
    const { jeton, id } = await creerCompte('marc@exemple.fr');
    await request(app)
      .post('/versements')
      .set('Authorization', jeton)
      .send(saisie(transitions, { parcours: 'premiere_souscription', partsInitiales: 4 }))
      .expect(400);
    await request(app)
      .post('/versements')
      .set('Authorization', jeton)
      .send(saisie(comete))
      .expect(400);
    const { rows } = await pool.query(
      `select (select count(*) from versement_programme where utilisateur_id = $1)::int as v,
              (select count(*) from dossier_investissement where utilisateur_id = $1)::int as d`,
      [id],
    );
    expect(rows[0]).toEqual({ v: 0, d: 0 });
  });

  it('mandats transmis une seule fois ; SCPI sans code : en attente ; remise à zéro', async () => {
    // Versement sur une SCPI sans code (retirée puis réimportée sans code, par exemple)
    await pool.query(`update scpi_catalog set code = null where id = $1`, [transitions]);
    const publies: { cle: string; message: MessageMandat }[] = [];
    const canal: CanalKafka = {
      active: true,
      publier: async (_topic, cle, message) => {
        publies.push({ cle, message: message as MessageMandat });
        return { topic: TOPIC, partition: 0, offset: '0' };
      },
      fermer: vi.fn(),
    };
    const service = creerTransmissionVersementsService(
      depotTransmissionVersements(db),
      canal,
      TOPIC,
      captureLogs().log,
    );

    expect(await service.transmettre()).toEqual({
      transmis: 1,
      enAttenteSansCode: 1,
      erreur: null,
    });
    expect(publies[0].message).toMatchObject({
      idVersement: publies[0].cle,
      codeSCPI: 'IRZE',
      delaiJouissance: null, // US-18 : délai absent du catalogue de test
      parcours: 'DEJA_PORTEUR',
      iban: IBAN,
      investisseur: { email: 'jean@exemple.fr', identite: { nom: 'Martin' } },
    });
    expect(await service.transmettre()).toMatchObject({ transmis: 0 });

    // Code revenu : le mandat en attente part, avec le dossier initial
    await pool.query(`update scpi_catalog set code = 'TREU' where id = $1`, [transitions]);
    expect(await service.transmettre()).toMatchObject({ transmis: 1, enAttenteSansCode: 0 });
    expect(publies[1].message).toMatchObject({
      parcours: 'PREMIERE_SOUSCRIPTION',
      idDossierInitial: expect.stringMatching(/^BS-\d{4}-\d{6}$/),
    });

    // Remise à zéro (outil de test) : versements effacés avant les dossiers
    await depotDonneesTest(db).viderDemandes();
    const { rows } = await pool.query('select count(*)::int as n from versement_programme');
    expect(rows[0].n).toBe(0);
  });
});
