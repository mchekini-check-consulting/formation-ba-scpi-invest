import { describe, expect, it, vi } from 'vitest';
import { depotDecisionsMemoire, depotVirementsMemoire } from './db/depot-memoire.js';
import { creerBoite } from './kafka/boite.js';
import { creerRemiseAZero } from './remise-a-zero.js';

async function preparer(purger: (() => Promise<Record<string, number>>) | null) {
  const decisions = depotDecisionsMemoire();
  await decisions.enregistrer({ idMessage: 'd-1', idDossier: 'BS-2026-000001' });
  await decisions.enregistrer({ idMessage: 'd-2', idDossier: 'BS-2026-000002' });
  const virements = depotVirementsMemoire();
  await virements.enregistrer({
    idMessage: 'v-1',
    iban: null,
    bic: null,
    montant: null,
    libelle: null,
    dateVirement: null,
    statut: 'anomalie',
    motifAnomalie: 'x',
    idDossier: null,
    referenceVirement: null,
    dateJouissance: null,
  });
  const boite = creerBoite();
  boite.ajouter({ partition: 0, offset: 0, valeur: '{"idMessage":"a"}' });
  const remise = creerRemiseAZero({ decisions, virements, boite, purger });
  return { remise, decisions, virements, boite };
}

describe('remise à zéro des données de test de la SCPI', () => {
  it('base, boîte et messages Kafka effacés', async () => {
    const purger = vi.fn().mockResolvedValue({ 'scpi.souscription.dossier.v1': 1 });
    const { remise, decisions, virements, boite } = await preparer(purger);
    expect(await remise.remettreAZero()).toEqual({
      decisions: 2,
      virements: 1,
      messagesBoite: 1,
      kafka: { active: true, messagesEffaces: { 'scpi.souscription.dossier.v1': 1 } },
    });
    expect(await decisions.parDossier()).toEqual({});
    expect(await virements.liste()).toEqual([]);
    expect(boite.liste()).toEqual([]);
    expect(boite.compteurs()).toEqual({ lus: 0, doublons: 0, invalides: 0 });
  });

  it('sans Kafka : base et boîte seulement', async () => {
    const { remise } = await preparer(null);
    expect((await remise.remettreAZero()).kafka).toEqual({ active: false });
  });

  it('effacement Kafka refusé : signalé, la base est quand même vidée', async () => {
    const purger = vi.fn().mockRejectedValue(new Error('Cluster authorization failed'));
    const { remise, decisions } = await preparer(purger);
    expect(await remise.remettreAZero()).toMatchObject({
      decisions: 2,
      kafka: { active: true, erreur: 'Error : Cluster authorization failed' },
    });
    expect(await decisions.parDossier()).toEqual({});
  });

  it('erreur Kafka sans message : type de l’erreur seul', async () => {
    const { remise } = await preparer(vi.fn().mockRejectedValue('panne'));
    expect((await remise.remettreAZero()).kafka).toEqual({ active: true, erreur: 'Error' });
  });
});
