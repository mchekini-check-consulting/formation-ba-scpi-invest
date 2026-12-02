import { describe, expect, it, vi } from 'vitest';
import { depotDecisionsMemoire, depotVirementsMemoire } from '../db/depot-memoire.js';
import { BIC_DEMO, IBAN_DEMO } from './decisions.js';
import {
  ANOMALIES,
  creerReceptionVirements,
  dateJouissance,
  montantDifferent,
} from './virements.js';

const TOPIC_PAIEMENT = 'scpi.souscription.paiement.v1';
const DOSSIER = 'BS-2026-001015';
const REFERENCE = 'SIP-COME-20261113-4HX8QA';

// Virement tel que publié par banque-investisseur
const virement = (champs: Record<string, unknown> = {}) =>
  JSON.stringify({
    idMessage: 'v-1',
    ibanBeneficiaire: IBAN_DEMO,
    bicBeneficiaire: BIC_DEMO,
    montant: 3000,
    libelle: REFERENCE,
    dateExecution: '2026-11-24',
    ...champs,
  });

// La SCPI a accepté D-1015 : 12 parts « Comète », 3 000 €, jouissance 5 mois
async function preparer() {
  const publier = vi.fn().mockResolvedValue(undefined);
  const decisions = depotDecisionsMemoire();
  await decisions.enregistrer(
    { idMessage: 'd-1', idDossier: DOSSIER, decision: 'ACCEPTEE', referenceVirement: REFERENCE },
    { codeScpi: 'COME', montant: 3000, delaiJouissance: 5 },
  );
  const depot = depotVirementsMemoire();
  let n = 0;
  const reception = creerReceptionVirements(
    publier,
    TOPIC_PAIEMENT,
    depot,
    decisions,
    () => `p-${++n}`,
  );
  return { publier, reception, depot };
}

describe('date d’entrée en jouissance', () => {
  it.each([
    ['2026-11-24', 5, '2027-05-01'], // exemple de l'US-15
    ['2026-11-01', 0, '2026-12-01'],
    ['2026-12-31', 1, '2027-02-01'],
    ['2026-11-24', null, '2026-12-01'], // délai non communiqué
  ])('payé le %s, délai %j mois : %s', (paye, delai, attendu) => {
    expect(dateJouissance(paye, delai)).toBe(attendu);
  });
});

describe('virements reçus par la SCPI (US-15)', () => {
  // Scénario « paiement reçu » côté SCPI
  it('tout correspond : rapproché, paiement envoyé à SCPI Invest', async () => {
    const { publier, reception, depot } = await preparer();
    const recu = await reception.recevoir(virement(), '0-1');
    expect(publier).toHaveBeenCalledWith(TOPIC_PAIEMENT, DOSSIER, {
      idMessage: 'p-1',
      idDossier: DOSSIER,
      referenceVirement: REFERENCE,
      montant: 3000,
      datePaiement: '2026-11-24',
      dateJouissance: '2027-05-01',
    });
    expect(recu).toMatchObject({
      idMessage: 'v-1',
      statut: 'rapproche',
      motifAnomalie: null,
      idDossier: DOSSIER,
      referenceVirement: REFERENCE,
      dateJouissance: '2027-05-01',
    });
    expect(await depot.liste()).toHaveLength(1);
  });

  it('référence au milieu du libellé, en minuscules, IBAN avec espaces, BIC court', async () => {
    const { publier, reception } = await preparer();
    const recu = await reception.recevoir(
      virement({
        libelle: `Souscription Comète ${REFERENCE.toLowerCase()} merci`,
        ibanBeneficiaire: 'fr76 3000 6000 0112 3456 7890 189',
        bicBeneficiaire: 'agrifrpp',
      }),
      '0-1',
    );
    expect(recu?.statut).toBe('rapproche');
    expect(publier).toHaveBeenCalledOnce();
  });

  it.each([
    [{ ibanBeneficiaire: 'FR1420041010050500013M02606' }, ANOMALIES.beneficiaire],
    [{ bicBeneficiaire: 'BNPAFRPPXXX' }, ANOMALIES.beneficiaire],
    [{ libelle: 'Souscription SCPI Comète' }, ANOMALIES.referenceAbsente],
    [{ libelle: 'SIP-XXXX-20261101-AAAAAA' }, ANOMALIES.referenceInconnue],
    [{ montant: 2999.99 }, montantDifferent(2999.99, 3000)],
    [{ montant: undefined }, ANOMALIES.illisible],
    [{ libelle: '  ' }, ANOMALIES.illisible],
    [{ dateExecution: '24/11/2026' }, ANOMALIES.illisible],
  ])('%j : anomalie (%s), rien envoyé', async (champs, motif) => {
    const { publier, reception } = await preparer();
    const recu = await reception.recevoir(virement(champs), '0-1');
    expect(recu).toMatchObject({ statut: 'anomalie', motifAnomalie: motif, idDossier: null });
    expect(publier).not.toHaveBeenCalled();
  });

  it('montant différent : message lisible en euros', () => {
    expect(montantDifferent(2999.99, 3000)).toBe(
      'Montant reçu (2 999,99 €) différent du montant attendu (3 000,00 €)',
    );
  });

  it('second virement pour un dossier déjà payé : anomalie, rien envoyé', async () => {
    const { publier, reception } = await preparer();
    await reception.recevoir(virement(), '0-1');
    const recu = await reception.recevoir(virement({ idMessage: 'v-2' }), '0-2');
    expect(recu).toMatchObject({ statut: 'anomalie', motifAnomalie: ANOMALIES.dejaPaye });
    expect(publier).toHaveBeenCalledOnce();
  });

  it('virement relu (redémarrage) : ignoré, rien envoyé une seconde fois', async () => {
    const { publier, reception, depot } = await preparer();
    await reception.recevoir(virement(), '0-1');
    expect(await reception.recevoir(virement(), '0-1')).toBeNull();
    expect(publier).toHaveBeenCalledOnce();
    expect(await depot.liste()).toHaveLength(1);
  });

  it('message illisible : anomalie gardée sous sa position Kafka, une seule fois', async () => {
    const { reception, depot } = await preparer();
    expect(await reception.recevoir('pas du json', '0-7')).toMatchObject({
      idMessage: 'kafka-0-7',
      statut: 'anomalie',
      motifAnomalie: ANOMALIES.illisible,
    });
    expect(await reception.recevoir('pas du json', '0-7')).toBeNull();
    expect(await depot.liste()).toHaveLength(1);
  });

  it('Kafka indisponible pour le paiement : erreur, virement non enregistré (relu)', async () => {
    const { publier, reception, depot } = await preparer();
    publier.mockRejectedValueOnce(new Error('Kafka indisponible'));
    await expect(reception.recevoir(virement(), '0-1')).rejects.toThrow('Kafka indisponible');
    expect(await depot.liste()).toEqual([]);
  });

  it('liste : les virements reçus, du plus récent au plus ancien', async () => {
    const { reception } = await preparer();
    await reception.recevoir(virement(), '0-1');
    await reception.recevoir(virement({ idMessage: 'v-2', montant: 10 }), '0-2');
    expect((await reception.liste()).map((v) => v.idMessage)).toEqual(['v-2', 'v-1']);
  });
});

describe('jouissance imposée à l’acceptation (US-18, outil de test)', () => {
  async function avecJouissance(jouissanceImposee: string) {
    const publier = vi.fn().mockResolvedValue(undefined);
    const decisions = depotDecisionsMemoire();
    await decisions.enregistrer(
      { idMessage: 'd-1', idDossier: DOSSIER, decision: 'ACCEPTEE', referenceVirement: REFERENCE },
      { codeScpi: 'COME', montant: 3000, delaiJouissance: 5, jouissanceImposee },
    );
    const reception = creerReceptionVirements(
      publier,
      TOPIC_PAIEMENT,
      depotVirementsMemoire(),
      decisions,
      () => 'p-1',
    );
    return { publier, reception };
  }

  it('jouissance imposée : reprise dans le paiement à la place du calcul', async () => {
    const { publier, reception } = await avecJouissance('2026-02-01');
    await reception.recevoir(virement({ dateExecution: '2026-01-15' }), '0-1');
    expect(publier).toHaveBeenCalledWith(
      TOPIC_PAIEMENT,
      DOSSIER,
      expect.objectContaining({ datePaiement: '2026-01-15', dateJouissance: '2026-02-01' }),
    );
  });

  it('jouissance imposée avant le virement : anomalie, rien envoyé', async () => {
    const { publier, reception } = await avecJouissance('2026-01-01');
    const recu = await reception.recevoir(virement({ dateExecution: '2026-01-15' }), '0-1');
    expect(recu).toMatchObject({
      statut: 'anomalie',
      motifAnomalie: ANOMALIES.jouissanceAvantVirement,
    });
    expect(publier).not.toHaveBeenCalled();
  });
});
