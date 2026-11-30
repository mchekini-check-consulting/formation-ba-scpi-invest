import { describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import {
  creerDecisionService,
  lireDecision,
  MOTIF_NON_COMMUNIQUE,
  MOTIFS,
  normaliserBic,
  normaliserIban,
  normaliserReference,
  type DepotDecision,
  type ResultatDecision,
} from './decision-service.js';

const TOPIC = 'scpi.souscription.decision.v1';
const DLQ = 'scpi.souscription.decision.v1.dlq';
const IBAN = 'FR7630006000011234567890189';
const BIC = 'AGRIFRPPXXX';
const REFERENCE = 'SIP-COME-20261113-4HX8QA';

const acceptation = (champs: Record<string, unknown> = {}) =>
  JSON.stringify({
    idMessage: 'm-1',
    idDossier: 'BS-2026-001015',
    decision: 'ACCEPTEE',
    iban: IBAN,
    bic: BIC,
    referenceVirement: REFERENCE,
    ...champs,
  });
const refus = (champs: Record<string, unknown> = {}) =>
  JSON.stringify({
    idMessage: 'm-2',
    idDossier: 'BS-2026-001002',
    decision: 'REFUSEE',
    codeMotif: 'KYC',
    libelleMotif: 'Dossier KYC incomplet',
    ...champs,
  });

function preparer(resultat: ResultatDecision = 'acceptee') {
  const enregistrer = vi.fn<DepotDecision['enregistrer']>().mockResolvedValue(resultat);
  const publier = vi.fn().mockResolvedValue({ topic: DLQ, partition: 0, offset: '0' });
  const { log, lignes } = captureLogs();
  const service = creerDecisionService({ enregistrer }, { publier }, log);
  const traiter = (valeur: string | null, cle: string | null = 'BS-2026-001015') =>
    service.traiter({ topic: TOPIC, cle, valeur });
  return { enregistrer, publier, lignes, traiter };
}

describe('IBAN et BIC', () => {
  it.each([
    [IBAN, IBAN],
    ['fr76 3000 6000 0112 3456 7890 189', IBAN],
    ['DE89370400440532013000', 'DE89370400440532013000'],
  ])('IBAN valide %s', (valeur, attendu) => {
    expect(normaliserIban(valeur)).toBe(attendu);
  });

  it.each([[undefined], [42], [''], ['FR7630006000011234567890188'], ['FR76-3000'], ['FR76AB']])(
    'IBAN invalide %j (format ou clé)',
    (valeur) => {
      expect(normaliserIban(valeur)).toBeNull();
    },
  );

  it.each([
    [BIC, BIC],
    [' agrifrpp ', 'AGRIFRPP'],
  ])('BIC valide %s', (valeur, attendu) => {
    expect(normaliserBic(valeur)).toBe(attendu);
  });

  it.each([[undefined], [''], ['AGRI'], ['AGRIFRPPXX'], ['1GRIFRPP']])(
    'BIC invalide %j',
    (valeur) => {
      expect(normaliserBic(valeur)).toBeNull();
    },
  );
});

describe('référence de virement fixée par la SCPI (RG2, US-15)', () => {
  it.each([
    [REFERENCE, REFERENCE],
    [' sip-come-20261113-4hx8qa ', REFERENCE],
    ['SIP-TREU-20261201-ZZ2345', 'SIP-TREU-20261201-ZZ2345'],
  ])('référence valide %j', (valeur, attendu) => {
    expect(normaliserReference(valeur)).toBe(attendu);
  });

  it.each([
    [undefined],
    [''],
    ['COME-20261113-4HX8QA'],
    ['SIP-COME-2026111-4HX8QA'],
    ['SIP-COME-20261113-4HX8Q'],
    ['SIP-COME-20261113-0HX8QA'], // 0, 1, I et O exclus
    ['SIP-COME-20261113-IHX8QA'],
  ])('référence invalide %j', (valeur) => {
    expect(normaliserReference(valeur)).toBeNull();
  });
});

describe('lecture d’une décision (C3)', () => {
  it('acceptation : IBAN et BIC normalisés, référence de la SCPI', () => {
    expect(
      lireDecision(JSON.parse(acceptation({ iban: 'fr76 3000 6000 0112 3456 7890 189' }))),
    ).toEqual({
      decision: {
        idMessage: 'm-1',
        idDossier: 1015,
        decision: 'ACCEPTEE',
        iban: IBAN,
        bic: BIC,
        reference: REFERENCE,
      },
    });
  });

  it('refus avec motif : libellé de la SCPI', () => {
    expect(lireDecision(JSON.parse(refus()))).toEqual({
      decision: {
        idMessage: 'm-2',
        idDossier: 1002,
        decision: 'REFUSEE',
        motif: 'Dossier KYC incomplet',
      },
    });
  });

  it.each([[undefined], [''], ['  '], [12]])(
    'refus sans libellé (%j) : motif non communiqué',
    (libelleMotif) => {
      expect(lireDecision(JSON.parse(refus({ libelleMotif })))).toMatchObject({
        decision: { motif: MOTIF_NON_COMMUNIQUE },
      });
    },
  );

  it('refus : IBAN et BIC ignorés', () => {
    expect(lireDecision(JSON.parse(refus({ iban: 'x', bic: 'y' })))).toMatchObject({
      decision: { decision: 'REFUSEE' },
    });
  });

  it.each([
    [null, MOTIFS.illisible],
    [{ idDossier: 'BS-2026-001015', decision: 'REFUSEE' }, MOTIFS.idMessage],
    [{ idMessage: 'a', idDossier: 'D-1015', decision: 'REFUSEE' }, MOTIFS.idDossier],
    [{ idMessage: 'a', idDossier: 'BS-2026-001015' }, MOTIFS.decision],
    [{ idMessage: 'a', idDossier: 'BS-2026-001015', decision: 'acceptee' }, MOTIFS.decision],
    [{ idMessage: 'a', idDossier: 'BS-2026-001015', decision: 'ACCEPTEE', bic: BIC }, MOTIFS.iban],
    [{ idMessage: 'a', idDossier: 'BS-2026-001015', decision: 'ACCEPTEE', iban: IBAN }, MOTIFS.bic],
    [
      { idMessage: 'a', idDossier: 'BS-2026-001015', decision: 'ACCEPTEE', iban: IBAN, bic: BIC },
      MOTIFS.reference,
    ],
  ])('message %j : rejeté (%s)', (json, motif) => {
    expect(lireDecision(json)).toEqual({ motif });
  });
});

describe('décision de la SCPI (US-14)', () => {
  // Scénario « acceptation »
  it('acceptation : enregistrée avec la référence fixée par la SCPI', async () => {
    const { enregistrer, publier, lignes, traiter } = preparer('acceptee');
    expect(await traiter(acceptation())).toBe('traite');
    expect(enregistrer).toHaveBeenCalledWith(
      {
        idMessage: 'm-1',
        idDossier: 1015,
        decision: 'ACCEPTEE',
        iban: IBAN,
        bic: BIC,
        reference: REFERENCE,
      },
      TOPIC,
    );
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({
        layer: 'service',
        msg: 'Décision : dossier passé à « Acceptée, en attente de paiement »',
        resultat: 'acceptee',
        decision: 'ACCEPTEE',
        idDossier: 'BS-2026-001015',
      }),
    );
  });

  // Scénarios « refus avec motif » et « refus sans motif »
  it('refus : enregistré avec le motif', async () => {
    const { enregistrer, lignes, traiter } = preparer('refusee');
    expect(await traiter(refus({ libelleMotif: undefined }), 'BS-2026-001002')).toBe('traite');
    expect(enregistrer.mock.calls[0][0]).toMatchObject({ motif: MOTIF_NON_COMMUNIQUE });
    expect(lignes).toContainEqual(
      expect.objectContaining({
        msg: 'Décision : dossier passé à « Refusée »',
        resultat: 'refusee',
      }),
    );
  });

  // RG7 : ni IBAN, ni BIC, ni motif dans les logs
  it('aucun IBAN, BIC ni motif dans les logs', async () => {
    const { lignes, traiter } = preparer('acceptee');
    await traiter(acceptation());
    await traiter(refus());
    const texte = JSON.stringify(lignes);
    expect(texte).not.toContain(IBAN);
    expect(texte).not.toContain(BIC);
    expect(texte).not.toContain('KYC incomplet');
  });

  it('doublon : ignoré, rien publié', async () => {
    const { publier, lignes, traiter } = preparer('doublon');
    expect(await traiter(acceptation())).toBe('doublon');
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({ msg: 'Décision déjà traitée, ignorée', resultat: 'doublon' }),
    );
  });

  // Scénario « seconde décision »
  it.each([
    ['deja_decide', MOTIFS.dejaDecide],
    ['dossier_inconnu', MOTIFS.dossierInconnu],
    ['reference_prise', MOTIFS.referencePrise],
  ] as const)('%s : publié sur le topic d’erreur avec le motif', async (resultat, motif) => {
    const { publier, lignes, traiter } = preparer(resultat);
    expect(await traiter(acceptation())).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(DLQ, 'BS-2026-001015', {
      motif,
      topic: TOPIC,
      rejeteLe: expect.any(String),
      message: JSON.parse(acceptation()),
    });
    expect(lignes).toContainEqual(
      expect.objectContaining({ level: 'WARN', resultat: 'rejete', motif }),
    );
  });

  it('champ manquant : rien enregistré, publié sur le topic d’erreur', async () => {
    const { enregistrer, publier, traiter } = preparer();
    expect(await traiter(acceptation({ iban: undefined }))).toBe('rejete');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(publier).toHaveBeenCalledWith(
      DLQ,
      'BS-2026-001015',
      expect.objectContaining({ motif: MOTIFS.iban }),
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
    const { publier, traiter } = preparer('deja_decide');
    publier.mockRejectedValue(new Error('Kafka indisponible'));
    await expect(traiter(acceptation())).rejects.toThrow('Kafka indisponible');
  });
});
