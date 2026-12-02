import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KafkaConfig } from '../kafka.js';
import { captureLogs } from '../logging/capture.js';
import { ecouterMouvements, type Lecteur } from './ecoute.js';

const CONFIG: KafkaConfig = {
  brokers: ['kafka:9092'],
  topicVirement: 'banque.virement.v1',
  topicMouvement: 'banque.mouvement.v1',
  groupe: 'banque-investisseur',
};

function fauxLecteur(consume: Lecteur['consume']) {
  return { consume: vi.fn(consume), close: vi.fn().mockResolvedValue(undefined) };
}

describe('lecture Kafka des mouvements (US-18)', () => {
  afterEach(() => vi.useRealTimers());

  it('sans configuration : désactivée, aucun lecteur créé', async () => {
    const { log, lignes } = captureLogs();
    const creer = vi.fn();
    const ecoute = ecouterMouvements(vi.fn(), null, log, creer);
    expect(creer).not.toHaveBeenCalled();
    expect(ecoute.etat()).toEqual({ active: false, connecte: false, erreur: null });
    expect(lignes[0].msg).toBe(
      'lecture Kafka des mouvements désactivée : KAFKA_BOOTSTRAP_SERVERS absente',
    );
    await ecoute.arreter();
  });

  it('lit depuis le début, sans marque-page, messages traités un par un dans l’ordre', async () => {
    const { log, lignes } = captureLogs();
    const flux = new EventEmitter();
    const lecteur = fauxLecteur(async () => flux);
    const ordre: (string | null)[] = [];
    const recevoir = vi.fn(async (valeur: string | null) => {
      await new Promise((fin) => setTimeout(fin, 5));
      ordre.push(valeur);
    });
    const ecoute = ecouterMouvements(recevoir, CONFIG, log, () => lecteur);
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    expect(lecteur.consume).toHaveBeenCalledWith({
      topics: ['banque.mouvement.v1'],
      mode: 'earliest',
      autocommit: false,
    });
    flux.emit('data', { value: '{"libelle":"Versement programmé V-2002"}' });
    flux.emit('data', { value: null });
    await vi.waitFor(() =>
      expect(ordre).toEqual(['{"libelle":"Versement programmé V-2002"}', null]),
    );
    // Jamais le contenu des messages dans les logs
    expect(JSON.stringify(lignes)).not.toContain('V-2002');
    await ecoute.arreter();
    expect(lecteur.close).toHaveBeenCalledWith(true);
  });

  it('Kafka injoignable : nouvelle tentative après le délai', async () => {
    vi.useFakeTimers();
    const { log, lignes } = captureLogs();
    const erreur = Object.assign(new Error('Connection refused'), { name: 'NetworkError' });
    const lecteurs = [
      fauxLecteur(async () => Promise.reject(erreur)),
      fauxLecteur(async () => new EventEmitter()),
    ];
    let n = 0;
    const ecoute = ecouterMouvements(vi.fn(), CONFIG, log, () => lecteurs[n++], 1000);
    await vi.waitFor(() =>
      expect(ecoute.etat()).toMatchObject({ connecte: false, erreur: 'NetworkError' }),
    );
    expect(lignes).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        msg: 'lecture Kafka des mouvements interrompue, nouvelle tentative',
      }),
    );
    expect(lecteurs[0].close).toHaveBeenCalledWith(true);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(ecoute.etat()).toMatchObject({ connecte: true, erreur: null }));
    await ecoute.arreter();
  });

  it('erreur de traitement (base indisponible) ou du flux : reprise depuis le début', async () => {
    vi.useFakeTimers();
    const flux = [new EventEmitter(), new EventEmitter(), new EventEmitter()];
    let n = 0;
    const recevoir = vi
      .fn()
      .mockRejectedValueOnce(new Error('base indisponible'))
      .mockResolvedValue('enregistre');
    const ecoute = ecouterMouvements(
      recevoir,
      CONFIG,
      captureLogs().log,
      () => fauxLecteur(async () => flux[n++]),
      1000,
    );
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    flux[0].emit('data', { value: 'm1' });
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(false));
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    flux[1].emit('data', { value: 'm1' });
    await vi.waitFor(() => expect(recevoir).toHaveBeenCalledTimes(2));

    flux[1].emit('error', new Error('coupure'));
    expect(ecoute.etat().connecte).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(ecoute.etat().connecte).toBe(true));
    await ecoute.arreter();
  });
});
