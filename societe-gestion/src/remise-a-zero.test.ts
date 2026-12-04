import { describe, expect, it, vi } from 'vitest';
import {
  depotAccusesMemoire,
  depotDecisionsMemoire,
  depotPrelevementsMemoire,
  depotRevenusMemoire,
  depotVirementsMemoire,
} from './db/depot-memoire.js';
import { creerBoite } from './kafka/boite.js';
import { creerRemiseAZero } from './remise-a-zero.js';

async function preparer(purger: (() => Promise<Record<string, number>>) | null) {
  const accuses = depotAccusesMemoire();
  await accuses.enregistrer({ idMessage: 'a-1', idDossier: 'BS-2026-000001' });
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
  const prelevements = depotPrelevementsMemoire();
  await prelevements.enregistrer(
    { idMessage: 'p-1', idVersement: 'V-2002', datePrelevement: '2026-12-05', montant: 200 },
    'TREU',
  );
  const revenus = depotRevenusMemoire();
  await revenus.enregistrer({
    idMessage: 'r-1',
    referencePaiement: 'PRL-TREU-20261205-4HX8QA',
    codeSCPI: 'TREU',
    periodeDebut: '2026-10',
    periodeFin: '2026-12',
    montantParPart: 2.5,
    nombreParts: 1,
    moisEnJouissance: 3,
    montant: 2.5,
    dateVersement: '2027-01-15',
  });
  const boite = creerBoite();
  boite.ajouter({ partition: 0, offset: 0, valeur: '{"idMessage":"a"}' });
  const mandats = creerBoite();
  mandats.ajouter({ partition: 0, offset: 0, valeur: '{"idMessage":"m"}' });
  mandats.ajouter({ partition: 0, offset: 1, valeur: '{"idMessage":"n"}' });
  const remise = creerRemiseAZero({
    accuses,
    decisions,
    virements,
    prelevements,
    revenus,
    boite,
    mandats,
    purger,
  });
  return { remise, accuses, decisions, virements, prelevements, revenus, boite, mandats };
}

describe('remise à zéro des données de test de la SCPI', () => {
  it('base, boîte et messages Kafka effacés', async () => {
    const purger = vi.fn().mockResolvedValue({ 'scpi.souscription.dossier.v1': 1 });
    const { remise, accuses, decisions, virements, prelevements, boite, mandats } =
      await preparer(purger);
    expect(await remise.remettreAZero()).toEqual({
      accuses: 1,
      decisions: 2,
      virements: 1,
      prelevements: 1,
      revenus: 1,
      messagesBoite: 1,
      mandats: 2,
      kafka: { active: true, messagesEffaces: { 'scpi.souscription.dossier.v1': 1 } },
    });
    expect(await accuses.parDossier()).toEqual({});
    expect(await decisions.parDossier()).toEqual({});
    expect(await virements.liste()).toEqual([]);
    expect(await prelevements.parVersement()).toEqual({});
    expect(mandats.liste()).toEqual([]);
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
