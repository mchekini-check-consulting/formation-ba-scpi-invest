import { describe, expect, it, vi } from 'vitest';
import { depotAccusesMemoire } from '../db/depot-memoire.js';
import { creerEnvoiAccuses, ErreurEnvoi, KAFKA_DESACTIVE, producteurKafka } from './accuses.js';

const TOPIC = 'scpi.souscription.accuse-reception.v1';
const MAINTENANT = new Date('2026-11-18T09:15:00Z');

function preparer() {
  const publier = vi.fn().mockResolvedValue(undefined);
  let n = 0;
  const depot = depotAccusesMemoire(() => MAINTENANT);
  const envoi = creerEnvoiAccuses(
    publier,
    TOPIC,
    depot,
    () => MAINTENANT,
    () => `id-${++n}`,
  );
  return { publier, envoi, depot };
}

describe('envoi des accusés de réception par la SCPI simulée (US-13)', () => {
  it('normal : message C3 avec nouvel idMessage et date, clé = idDossier', async () => {
    const { publier, envoi } = preparer();
    const message = await envoi.envoyer('BS-2026-001041', 'normal');
    expect(message).toEqual({
      idMessage: 'id-1',
      idDossier: 'BS-2026-001041',
      dateReception: '2026-11-18T09:15:00.000Z',
    });
    expect(publier).toHaveBeenCalledWith(TOPIC, 'BS-2026-001041', message);
  });

  it('doublon : renvoie à l’identique le dernier accusé du dossier', async () => {
    const { publier, envoi } = preparer();
    const premier = await envoi.envoyer('BS-2026-001041', 'normal');
    expect(await envoi.envoyer('BS-2026-001041', 'doublon')).toEqual(premier);
    expect(publier).toHaveBeenLastCalledWith(TOPIC, 'BS-2026-001041', premier);
  });

  it('doublon sans accusé déjà envoyé : 409, rien publié', async () => {
    const { publier, envoi } = preparer();
    await expect(envoi.envoyer('BS-2026-001041', 'doublon')).rejects.toMatchObject({ status: 409 });
    expect(publier).not.toHaveBeenCalled();
  });

  it('invalide : sans dateReception, et pas retenu pour le doublon', async () => {
    const { envoi } = preparer();
    expect(await envoi.envoyer('BS-2026-001041', 'invalide')).toEqual({
      idMessage: 'id-1',
      idDossier: 'BS-2026-001041',
    });
    await expect(envoi.envoyer('BS-2026-001041', 'doublon')).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    [undefined, 'normal'],
    ['1041', 'normal'],
    ['BS-2026-001041', 'autre'],
  ])('demande invalide (%s, %s) : 400', async (idDossier, variante) => {
    const { envoi } = preparer();
    await expect(envoi.envoyer(idDossier, variante)).rejects.toMatchObject({ status: 400 });
  });

  it('sans Kafka : 503', async () => {
    const envoi = creerEnvoiAccuses(null, TOPIC, depotAccusesMemoire());
    const erreur = await envoi.envoyer('BS-2026-000001', 'normal').catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(ErreurEnvoi);
    expect(erreur).toMatchObject({ status: 503, message: KAFKA_DESACTIVE });
  });

  it('AN-46 : accusé normal gardé (décision possible), doublon et invalide non retenus', async () => {
    const { envoi, depot } = preparer();
    expect(await envoi.historique()).toEqual({});
    await envoi.envoyer('BS-2026-000002', 'invalide');
    expect(await depot.dernier('BS-2026-000002')).toBeNull();
    const premier = await envoi.envoyer('BS-2026-001041', 'normal', '2026-01-20');
    await envoi.envoyer('BS-2026-001041', 'doublon');
    const second = await envoi.envoyer('BS-2026-001041', 'normal');
    expect(await depot.dernier('BS-2026-001041')).toEqual(second);
    expect(await envoi.historique()).toEqual({
      'BS-2026-001041': {
        idMessage: second.idMessage,
        dateReception: '2026-11-18T09:15:00.000Z',
        envoyeLe: MAINTENANT.toISOString(),
      },
    });
    expect(premier.idMessage).not.toBe(second.idMessage);
    expect(await depot.vider()).toBe(2);
    expect(await envoi.historique()).toEqual({});
  });

  it('AN-46 : publication en échec : accusé non retenu', async () => {
    const { publier, envoi, depot } = preparer();
    publier.mockRejectedValueOnce(new Error('Kafka indisponible'));
    await expect(envoi.envoyer('BS-2026-001041', 'normal')).rejects.toThrow('Kafka indisponible');
    expect(await depot.dernier('BS-2026-001041')).toBeNull();
  });

  it('dépôt en mémoire : un idMessage enregistré une fois ; accusé sans date', async () => {
    const depot = depotAccusesMemoire(() => MAINTENANT);
    await depot.enregistrer({ idMessage: 'a-1', idDossier: 'BS-2026-000001' });
    await depot.enregistrer({ idMessage: 'a-1', idDossier: 'BS-2026-000001' });
    expect(await depot.parDossier()).toEqual({
      'BS-2026-000001': {
        idMessage: 'a-1',
        dateReception: null,
        envoyeLe: MAINTENANT.toISOString(),
      },
    });
    expect(await depot.vider()).toBe(1);
  });

  it('producteur : null sans configuration', () => {
    expect(producteurKafka(null)).toBeNull();
  });
});

describe('date de réception choisie (US-18, outil de test)', () => {
  it('date choisie : à midi UTC ; vide : maintenant ; invalide : 400', async () => {
    const { envoi } = preparer();
    expect((await envoi.envoyer('BS-2026-001041', 'normal', '2026-01-20')).dateReception).toBe(
      '2026-01-20T12:00:00.000Z',
    );
    expect((await envoi.envoyer('BS-2026-001041', 'normal', '')).dateReception).toBe(
      '2026-11-18T09:15:00.000Z',
    );
    await expect(envoi.envoyer('BS-2026-001041', 'normal', '20/01/2026')).rejects.toMatchObject({
      status: 400,
      message: 'dateReception : date AAAA-MM-JJ attendue (années 2000 à 2099).',
    });
  });
});
