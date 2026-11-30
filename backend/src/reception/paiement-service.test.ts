import { describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import {
  creerPaiementService,
  lireDate,
  lirePaiement,
  MOTIFS,
  type DepotPaiement,
  type ResultatPaiement,
} from './paiement-service.js';

const TOPIC = 'scpi.souscription.paiement.v1';
const DLQ = 'scpi.souscription.paiement.v1.dlq';
const REFERENCE = 'SIP-COME-20261113-4HX8QA';

const paiement = (champs: Record<string, unknown> = {}) =>
  JSON.stringify({
    idMessage: 'p-1',
    idDossier: 'BS-2026-001015',
    referenceVirement: REFERENCE,
    montant: 3000,
    datePaiement: '2026-11-24',
    dateJouissance: '2027-05-01',
    ...champs,
  });

function preparer(resultat: ResultatPaiement = 'paye') {
  const enregistrer = vi.fn<DepotPaiement['enregistrer']>().mockResolvedValue(resultat);
  const publier = vi.fn().mockResolvedValue({ topic: DLQ, partition: 0, offset: '0' });
  const { log, lignes } = captureLogs();
  const service = creerPaiementService({ enregistrer }, { publier }, log);
  const traiter = (valeur: string | null, cle: string | null = 'BS-2026-001015') =>
    service.traiter({ topic: TOPIC, cle, valeur });
  return { enregistrer, publier, lignes, traiter };
}

describe('dates du paiement', () => {
  it.each([['2026-11-24'], ['2028-02-29']])('date valide %s', (valeur) => {
    expect(lireDate(valeur)).toBe(valeur);
  });

  it.each([
    [undefined],
    [''],
    ['24/11/2026'],
    ['2026-02-30'],
    ['2026-11-24T10:00:00Z'],
    [20261124],
  ])('date invalide %j', (valeur) => {
    expect(lireDate(valeur)).toBeNull();
  });
});

describe('lecture d’un paiement (C3)', () => {
  it('paiement : référence normalisée, dates', () => {
    expect(
      lirePaiement(JSON.parse(paiement({ referenceVirement: ' sip-come-20261113-4hx8qa ' }))),
    ).toEqual({
      paiement: {
        idMessage: 'p-1',
        reference: REFERENCE,
        datePaiement: '2026-11-24',
        dateJouissance: '2027-05-01',
      },
    });
  });

  it.each([
    [null, MOTIFS.illisible],
    [{ referenceVirement: REFERENCE }, MOTIFS.idMessage],
    [{ idMessage: 'a', referenceVirement: 'D-1015' }, MOTIFS.reference],
    [{ idMessage: 'a', referenceVirement: REFERENCE }, MOTIFS.datePaiement],
    [
      { idMessage: 'a', referenceVirement: REFERENCE, datePaiement: '2026-11-24' },
      MOTIFS.dateJouissance,
    ],
    [
      {
        idMessage: 'a',
        referenceVirement: REFERENCE,
        datePaiement: '2026-11-24',
        dateJouissance: '2026-11-01',
      },
      MOTIFS.jouissanceAvantPaiement,
    ],
  ])('message %j : rejeté (%s)', (json, motif) => {
    expect(lirePaiement(json)).toEqual({ motif });
  });
});

describe('paiement reçu par la SCPI (US-15)', () => {
  // Scénario « paiement reçu »
  it('paiement : enregistré, dossier actif', async () => {
    const { enregistrer, publier, lignes, traiter } = preparer('paye');
    expect(await traiter(paiement())).toBe('traite');
    expect(enregistrer).toHaveBeenCalledWith(
      {
        idMessage: 'p-1',
        reference: REFERENCE,
        datePaiement: '2026-11-24',
        dateJouissance: '2027-05-01',
      },
      TOPIC,
    );
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({
        layer: 'service',
        msg: 'Paiement : dossier passé à « Paiement reçu, investissement actif »',
        resultat: 'paye',
        reference: REFERENCE,
      }),
    );
  });

  it('doublon : ignoré, rien publié', async () => {
    const { publier, lignes, traiter } = preparer('doublon');
    expect(await traiter(paiement())).toBe('doublon');
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({ msg: 'Paiement déjà traité, ignoré', resultat: 'doublon' }),
    );
  });

  // Scénario « référence inconnue » ; dossier à un autre statut (RG4)
  it.each([
    ['reference_inconnue', MOTIFS.referenceInconnue],
    ['statut_incompatible', MOTIFS.statutIncompatible],
  ] as const)('%s : publié sur le topic d’erreur avec le motif', async (resultat, motif) => {
    const { publier, lignes, traiter } = preparer(resultat);
    expect(await traiter(paiement())).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(DLQ, 'BS-2026-001015', {
      motif,
      topic: TOPIC,
      rejeteLe: expect.any(String),
      message: JSON.parse(paiement()),
    });
    expect(lignes).toContainEqual(
      expect.objectContaining({ level: 'WARN', resultat: 'rejete', motif }),
    );
  });

  it('champ manquant : rien enregistré, publié sur le topic d’erreur', async () => {
    const { enregistrer, publier, traiter } = preparer();
    expect(await traiter(paiement({ dateJouissance: undefined }))).toBe('rejete');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(publier).toHaveBeenCalledWith(
      DLQ,
      'BS-2026-001015',
      expect.objectContaining({ motif: MOTIFS.dateJouissance }),
    );
  });

  it('message illisible, sans clé : texte brut publié sur le topic d’erreur', async () => {
    const { publier, traiter } = preparer();
    expect(await traiter('pas du json', null)).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(
      DLQ,
      'inconnu',
      expect.objectContaining({ motif: MOTIFS.illisible, message: 'pas du json' }),
    );
  });

  it('topic d’erreur indisponible : l’erreur remonte (message relu plus tard)', async () => {
    const { publier, traiter } = preparer('reference_inconnue');
    publier.mockRejectedValue(new Error('Kafka indisponible'));
    await expect(traiter(paiement())).rejects.toThrow('Kafka indisponible');
  });
});
