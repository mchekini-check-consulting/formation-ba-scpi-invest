import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import { creerBoite } from './boite.js';
import type { KafkaConfig } from './config.js';
import { ecouterKafka, type Lecteur } from './ecoute.js';

const CONFIG: KafkaConfig = {
  brokers: ['kafka:9092'],
  topic: 'scpi.souscription.dossier.v1',
  groupe: 'societe-gestion',
};

function fauxLecteur(consume: Lecteur['consume']) {
  return { consume: vi.fn(consume), close: vi.fn().mockResolvedValue(undefined) };
}

describe('lecture Kafka de la société de gestion', () => {
  afterEach(() => vi.useRealTimers());

  it('sans configuration : désactivée, aucun lecteur créé', () => {
    const { log, lignes } = captureLogs();
    const creer = vi.fn();
    const ecoute = ecouterKafka(creerBoite(), null, log, creer);
    expect(creer).not.toHaveBeenCalled();
    expect(ecoute.etat()).toEqual({
      active: false,
      connecte: false,
      topic: null,
      groupe: null,
      erreur: null,
    });
    expect(lignes[0].msg).toBe('lecture Kafka désactivée : KAFKA_BOOTSTRAP_SERVERS absente');
  });

  it('lit depuis le début, sans enregistrer de marque-page, et range les messages', async () => {
    const { log, lignes } = captureLogs();
    const flux = new EventEmitter();
    const lecteur = fauxLecteur(async () => flux);
    const boite = creerBoite();
    const ecoute = ecouterKafka(boite, CONFIG, log, () => lecteur);

    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    expect(lecteur.consume).toHaveBeenCalledWith({
      topics: ['scpi.souscription.dossier.v1'],
      mode: 'earliest',
      autocommit: false,
    });
    flux.emit('data', {
      partition: 0,
      offset: 4n,
      key: 'BS-2026-001041',
      value: JSON.stringify({
        idMessage: 'x',
        investisseur: { nom: 'Martin', email: 'claire@exemple.test' },
      }),
      timestamp: 1795700000000n,
    });
    expect(boite.liste()[0]).toMatchObject({ cle: 'BS-2026-001041', offset: '4' });
    // Jamais le contenu des messages dans les logs
    const texte = JSON.stringify(lignes);
    expect(texte).not.toContain('Martin');
    expect(texte).not.toContain('claire@exemple.test');
    await ecoute.arreter();
    expect(lecteur.close).toHaveBeenCalled();
  });

  it('Kafka injoignable : backend toujours debout, nouvelle tentative après le délai', async () => {
    vi.useFakeTimers();
    const { log, lignes } = captureLogs();
    const erreur = Object.assign(new Error('Connection refused'), { name: 'NetworkError' });
    const lecteurs = [
      fauxLecteur(async () => Promise.reject(erreur)),
      fauxLecteur(async () => new EventEmitter()),
    ];
    let n = 0;
    const ecoute = ecouterKafka(creerBoite(), CONFIG, log, () => lecteurs[n++], 1000);

    await vi.waitFor(() =>
      expect(ecoute.etat()).toMatchObject({ connecte: false, erreur: 'NetworkError' }),
    );
    expect(lignes).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        msg: 'lecture Kafka interrompue, nouvelle tentative',
      }),
    );
    expect(lecteurs[0].close).toHaveBeenCalledWith(true);

    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(ecoute.etat()).toMatchObject({ connecte: true, erreur: null }));
    await ecoute.arreter();
  });

  it('lecture interrompue en cours de route : reprise depuis le début, sans double', async () => {
    vi.useFakeTimers();
    const flux = [new EventEmitter(), new EventEmitter()];
    let n = 0;
    const boite = creerBoite();
    const ecoute = ecouterKafka(
      boite,
      CONFIG,
      captureLogs().log,
      () => fauxLecteur(async () => flux[n++]),
      1000,
    );
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    const message = { partition: 0, offset: 0n, key: 'BS-2026-000001', value: '{"idMessage":"a"}' };
    flux[0].emit('data', message);

    flux[0].emit('error', new Error('coupure'));
    expect(ecoute.etat().connecte).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    flux[1].emit('data', message);

    expect(boite.liste()).toHaveLength(1);
    await ecoute.arreter();
  });

  it('virements (US-15) : topic lu en plus, traités un par un hors de la boîte', async () => {
    const flux = new EventEmitter();
    const lecteur = fauxLecteur(async () => flux);
    const boite = creerBoite();
    const ordre: string[] = [];
    const recevoir = vi.fn(async (valeur: string | null, position: string) => {
      await new Promise((fin) => setTimeout(fin, 5));
      ordre.push(`${valeur}@${position}`);
    });
    const config = { ...CONFIG, topicVirement: 'banque.virement.v1' } as KafkaConfig;
    const ecoute = ecouterKafka(boite, config, captureLogs().log, () => lecteur, 1000, recevoir);
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    expect(lecteur.consume).toHaveBeenCalledWith(
      expect.objectContaining({ topics: ['scpi.souscription.dossier.v1', 'banque.virement.v1'] }),
    );
    flux.emit('data', { topic: 'banque.virement.v1', partition: 0, offset: 1n, value: 'v1' });
    flux.emit('data', { topic: 'banque.virement.v1', partition: 0, offset: 2n, value: 'v2' });
    await vi.waitFor(() => expect(ordre).toEqual(['v1@0-1', 'v2@0-2']));
    expect(boite.liste()).toEqual([]);
    await ecoute.arreter();
  });

  it('mandats (US-18) : topic lu en plus, rangés à part des dossiers', async () => {
    const flux = new EventEmitter();
    const lecteur = fauxLecteur(async () => flux);
    const boite = creerBoite();
    const mandats = creerBoite();
    const config = {
      ...CONFIG,
      topicVirement: 'banque.virement.v1',
      topicMandat: 'scpi.versement-programme.mandat.v1',
    } as KafkaConfig;
    const ecoute = ecouterKafka(
      boite,
      config,
      captureLogs().log,
      () => lecteur,
      1000,
      vi.fn(),
      mandats,
    );
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    expect(lecteur.consume).toHaveBeenCalledWith(
      expect.objectContaining({
        topics: [
          'scpi.souscription.dossier.v1',
          'banque.virement.v1',
          'scpi.versement-programme.mandat.v1',
        ],
      }),
    );
    flux.emit('data', {
      topic: 'scpi.versement-programme.mandat.v1',
      partition: 0,
      offset: 3n,
      key: 'V-2002',
      value: '{"idMessage":"m","idVersement":"V-2002"}',
    });
    flux.emit('data', {
      topic: 'scpi.souscription.dossier.v1',
      partition: 0,
      offset: 4n,
      key: 'BS-2026-001041',
      value: '{"idMessage":"d"}',
    });
    expect(mandats.liste()).toEqual([expect.objectContaining({ cle: 'V-2002' })]);
    expect(boite.liste()).toEqual([expect.objectContaining({ cle: 'BS-2026-001041' })]);
    await ecoute.arreter();
  });

  it('virement en erreur : lecture relancée depuis le début', async () => {
    vi.useFakeTimers();
    const flux = [new EventEmitter(), new EventEmitter()];
    let n = 0;
    const recevoir = vi.fn().mockRejectedValueOnce(new Error('Kafka indisponible'));
    const config = { ...CONFIG, topicVirement: 'banque.virement.v1' } as KafkaConfig;
    const ecoute = ecouterKafka(
      creerBoite(),
      config,
      captureLogs().log,
      () => fauxLecteur(async () => flux[n++]),
      1000,
      recevoir,
    );
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    flux[0].emit('data', { topic: 'banque.virement.v1', partition: 0, offset: 1n, value: 'v1' });
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(false));
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(n).toBe(2));
    await ecoute.arreter();
  });

  it('arrêté pendant une attente : plus aucune tentative', async () => {
    vi.useFakeTimers();
    const creer = vi.fn(() => fauxLecteur(async () => Promise.reject(new Error('panne'))));
    const ecoute = ecouterKafka(creerBoite(), CONFIG, captureLogs().log, creer, 1000);
    await vi.waitFor(() => expect(ecoute.etat().erreur).toBe('Error'));
    await ecoute.arreter();
    await vi.advanceTimersByTimeAsync(5000);
    expect(creer).toHaveBeenCalledTimes(1);
  });
});
