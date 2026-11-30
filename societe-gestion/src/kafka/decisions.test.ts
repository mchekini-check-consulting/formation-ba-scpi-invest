import { describe, expect, it, vi } from 'vitest';
import { depotDecisionsMemoire } from '../db/depot-memoire.js';
import { ErreurEnvoi, KAFKA_DESACTIVE } from './accuses.js';
import { BIC_DEMO, CODE_MOTIF_DEMO, creerEnvoiDecisions, IBAN_DEMO } from './decisions.js';

const TOPIC = 'scpi.souscription.decision.v1';
const DOSSIER = 'BS-2026-001015';
const ENVOYEE_LE = new Date('2026-11-30T14:00:00Z');

function preparer() {
  const publier = vi.fn().mockResolvedValue(undefined);
  let n = 0;
  const envoi = creerEnvoiDecisions(
    publier,
    TOPIC,
    depotDecisionsMemoire(() => ENVOYEE_LE),
    () => `id-${++n}`,
  );
  return { publier, envoi };
}

describe('décisions déjà envoyées (écran de test)', () => {
  it('par dossier, la plus récente d’abord ; doublons et invalides non retenus', async () => {
    const { envoi } = preparer();
    expect(await envoi.historique()).toEqual({});
    await envoi.envoyer(DOSSIER, 'acceptee');
    await envoi.envoyer(DOSSIER, 'doublon');
    await envoi.envoyer(DOSSIER, 'invalide');
    await envoi.envoyer(DOSSIER, 'refusee', 'Dossier KYC incomplet');
    await envoi.envoyer('BS-2026-001002', 'refusee');
    expect(await envoi.historique()).toEqual({
      [DOSSIER]: [
        {
          idMessage: 'id-3',
          decision: 'REFUSEE',
          libelleMotif: 'Dossier KYC incomplet',
          envoyeeLe: ENVOYEE_LE.toISOString(),
        },
        {
          idMessage: 'id-1',
          decision: 'ACCEPTEE',
          libelleMotif: null,
          envoyeeLe: ENVOYEE_LE.toISOString(),
        },
      ],
      'BS-2026-001002': [
        {
          idMessage: 'id-4',
          decision: 'REFUSEE',
          libelleMotif: null,
          envoyeeLe: ENVOYEE_LE.toISOString(),
        },
      ],
    });
  });

  it('publication en échec : décision non retenue', async () => {
    const { publier, envoi } = preparer();
    publier.mockRejectedValueOnce(new Error('Kafka indisponible'));
    await expect(envoi.envoyer(DOSSIER, 'acceptee')).rejects.toThrow('Kafka indisponible');
    expect(await envoi.historique()).toEqual({});
  });
});

describe('envoi des décisions par la SCPI simulée (US-14)', () => {
  it('acceptée : message C3 avec IBAN et BIC, clé = idDossier', async () => {
    const { publier, envoi } = preparer();
    const message = await envoi.envoyer(DOSSIER, 'acceptee');
    expect(message).toEqual({
      idMessage: 'id-1',
      idDossier: DOSSIER,
      decision: 'ACCEPTEE',
      iban: IBAN_DEMO,
      bic: BIC_DEMO,
    });
    expect(publier).toHaveBeenCalledWith(TOPIC, DOSSIER, message);
  });

  it('refusée avec motif : code et libellé (espaces retirés)', async () => {
    const { envoi } = preparer();
    expect(await envoi.envoyer(DOSSIER, 'refusee', '  Dossier KYC incomplet ')).toEqual({
      idMessage: 'id-1',
      idDossier: DOSSIER,
      decision: 'REFUSEE',
      codeMotif: CODE_MOTIF_DEMO,
      libelleMotif: 'Dossier KYC incomplet',
    });
  });

  it.each([[undefined], [''], ['   '], [42]])(
    'refusée sans motif (%j) : ni code ni libellé',
    async (motif) => {
      const { envoi } = preparer();
      expect(await envoi.envoyer(DOSSIER, 'refusee', motif)).toEqual({
        idMessage: 'id-1',
        idDossier: DOSSIER,
        decision: 'REFUSEE',
      });
    },
  );

  it('doublon : renvoie à l’identique la dernière décision du dossier', async () => {
    const { publier, envoi } = preparer();
    await envoi.envoyer(DOSSIER, 'acceptee');
    const refus = await envoi.envoyer(DOSSIER, 'refusee');
    expect(await envoi.envoyer(DOSSIER, 'doublon')).toEqual(refus);
    expect(publier).toHaveBeenLastCalledWith(TOPIC, DOSSIER, refus);
  });

  it('doublon sans décision déjà envoyée : 409, rien publié', async () => {
    const { publier, envoi } = preparer();
    await expect(envoi.envoyer(DOSSIER, 'doublon')).rejects.toMatchObject({ status: 409 });
    expect(publier).not.toHaveBeenCalled();
  });

  it('invalide : sans decision, et pas retenue pour le doublon', async () => {
    const { envoi } = preparer();
    expect(await envoi.envoyer(DOSSIER, 'invalide')).toEqual({
      idMessage: 'id-1',
      idDossier: DOSSIER,
    });
    await expect(envoi.envoyer(DOSSIER, 'doublon')).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    [undefined, 'acceptee', ''],
    ['1015', 'acceptee', ''],
    [DOSSIER, 'autre', ''],
    [DOSSIER, 'refusee', 'x'.repeat(201)],
  ])('demande invalide (%s, %s) : 400', async (idDossier, variante, motif) => {
    const { publier, envoi } = preparer();
    await expect(envoi.envoyer(idDossier, variante, motif)).rejects.toMatchObject({ status: 400 });
    expect(publier).not.toHaveBeenCalled();
  });

  it('sans Kafka : 503', async () => {
    const envoi = creerEnvoiDecisions(null, TOPIC, depotDecisionsMemoire());
    const erreur = await envoi.envoyer(DOSSIER, 'acceptee').catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(ErreurEnvoi);
    expect(erreur).toMatchObject({ status: 503, message: KAFKA_DESACTIVE });
  });
});
