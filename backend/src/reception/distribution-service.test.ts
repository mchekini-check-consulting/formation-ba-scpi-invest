import { describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import {
  creerDistributionService,
  lireDistribution,
  lireMois,
  moisDeLaPeriode,
  MOTIFS,
  type DepotDistribution,
  type ResultatDistribution,
} from './distribution-service.js';

const TOPIC = 'scpi.revenus.distribution.v1';
const DLQ = 'scpi.revenus.distribution.v1.dlq';
const SIP = 'SIP-TREU-20261113-4HX8QA';
const PRL = 'PRL-TREU-20261205-4HX8QA';

// 5 parts, 2,50 € par part pour la période oct.-déc. 2026, 3 mois sur 3 en jouissance :
// 5 × 2,50 × 3 ÷ 3 = 12,50 €
const message = (champs: Record<string, unknown> = {}) => ({
  idMessage: 'r-1',
  referencePaiement: SIP,
  codeSCPI: 'TREU',
  periodeDebut: '2026-10',
  periodeFin: '2026-12',
  montantParPart: 2.5,
  nombreParts: 5,
  moisEnJouissance: 3,
  montant: 12.5,
  dateVersement: '2027-01-15',
  ...champs,
});

function preparer(resultat: ResultatDistribution = 'verse') {
  const enregistrer = vi.fn<DepotDistribution['enregistrer']>().mockResolvedValue(resultat);
  const publier = vi.fn().mockResolvedValue({ topic: DLQ, partition: 0, offset: '0' });
  const { log, lignes } = captureLogs();
  const service = creerDistributionService({ enregistrer }, { publier }, log);
  const traiter = (valeur: string | null, cle: string | null = SIP) =>
    service.traiter({ topic: TOPIC, cle, valeur });
  return { enregistrer, publier, lignes, traiter };
}

describe('période des revenus', () => {
  it.each([['2026-10'], ['2027-01'], ['2026-12']])('mois valide %s', (valeur) => {
    expect(lireMois(valeur)).toBe(valeur);
  });

  it.each([[undefined], ['2026-13'], ['2026-00'], ['2026-1'], ['10/2026'], [202610]])(
    'mois invalide %j',
    (valeur) => {
      expect(lireMois(valeur)).toBeNull();
    },
  );

  it('nombre de mois, période inclusive (à cheval sur deux années)', () => {
    expect(moisDeLaPeriode('2026-10', '2026-12')).toBe(3);
    expect(moisDeLaPeriode('2026-12', '2026-12')).toBe(1);
    expect(moisDeLaPeriode('2026-11', '2027-02')).toBe(4);
  });
});

describe('lecture d’un versement de revenus', () => {
  it('référence de virement (dossier ponctuel), normalisée', () => {
    expect(lireDistribution(message({ referencePaiement: ` ${SIP.toLowerCase()} ` }))).toEqual({
      distribution: {
        idMessage: 'r-1',
        reference: SIP,
        periodeDebut: '2026-10',
        periodeFin: '2026-12',
        montantParPart: 2.5,
        nombreParts: 5,
        moisEnJouissance: 3,
        montant: 12.5,
        dateVersement: '2027-01-15',
      },
    });
  });

  it('référence de prélèvement (versement programmé) ; prorata 1 mois sur 3', () => {
    expect(
      lireDistribution(
        message({ referencePaiement: PRL, nombreParts: 1, moisEnJouissance: 1, montant: 0.83 }),
      ),
    ).toEqual({
      distribution: expect.objectContaining({ reference: PRL, moisEnJouissance: 1, montant: 0.83 }),
    });
  });

  it.each([
    [null, MOTIFS.illisible],
    [message({ idMessage: '' }), MOTIFS.idMessage],
    [message({ referencePaiement: 'D-1015' }), MOTIFS.reference],
    [message({ periodeDebut: '2026-13' }), MOTIFS.periodeDebut],
    [message({ periodeFin: undefined }), MOTIFS.periodeFin],
    [message({ periodeDebut: '2027-01' }), MOTIFS.periodeInversee],
    [message({ montantParPart: 0 }), MOTIFS.montantParPart],
    [message({ nombreParts: 2.5 }), MOTIFS.nombreParts],
    [message({ moisEnJouissance: 0 }), MOTIFS.moisEnJouissance],
    [message({ moisEnJouissance: 4 }), MOTIFS.moisEnJouissance],
    [message({ montant: -1 }), MOTIFS.montant],
    [message({ montant: 37.5 }), MOTIFS.montantIncoherent],
    [message({ dateVersement: '15/01/2027' }), MOTIFS.dateVersement],
  ])('message %j : rejeté (%s)', (json, motif) => {
    expect(lireDistribution(json)).toEqual({ motif });
  });
});

describe('revenus versés par la SCPI (US-18)', () => {
  it('versés : enregistrés, rien sur le topic d’erreur', async () => {
    const { enregistrer, publier, lignes, traiter } = preparer('verse');
    expect(await traiter(JSON.stringify(message()))).toBe('traite');
    expect(enregistrer).toHaveBeenCalledWith(expect.objectContaining({ reference: SIP }), TOPIC);
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({
        layer: 'service',
        msg: 'Revenus versés enregistrés',
        resultat: 'verse',
        reference: SIP,
        periode: '2026-10/2026-12',
      }),
    );
  });

  it('doublon : ignoré, rien publié', async () => {
    const { publier, lignes, traiter } = preparer('doublon');
    expect(await traiter(JSON.stringify(message()))).toBe('doublon');
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({ msg: 'Revenus déjà traités, ignorés', resultat: 'doublon' }),
    );
  });

  it.each([
    ['placement_inconnu', MOTIFS.placementInconnu],
    ['statut_incompatible', MOTIFS.statutIncompatible],
    ['nue_propriete', MOTIFS.nuePropriete],
    ['parts_differentes', MOTIFS.partsDifferentes],
    ['periode_deja_versee', MOTIFS.periodeDejaVersee],
  ] as const)('%s : publié sur le topic d’erreur avec le motif', async (resultat, motif) => {
    const { publier, lignes, traiter } = preparer(resultat);
    expect(await traiter(JSON.stringify(message()))).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(DLQ, SIP, {
      motif,
      topic: TOPIC,
      rejeteLe: expect.any(String),
      message: message(),
    });
    expect(lignes).toContainEqual(
      expect.objectContaining({ level: 'WARN', resultat: 'rejete', motif }),
    );
  });

  it('message invalide : topic d’erreur, rien enregistré (clé absente : « inconnu »)', async () => {
    const { enregistrer, publier, traiter } = preparer();
    expect(await traiter('[]', null)).toBe('rejete');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(publier).toHaveBeenCalledWith(
      DLQ,
      'inconnu',
      expect.objectContaining({ message: '[]' }),
    );
  });
});
