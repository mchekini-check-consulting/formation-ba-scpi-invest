import { describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../logging/capture.js';
import {
  creerPrelevementService,
  idDepuisNumeroVersement,
  lirePrelevement,
  MOTIFS,
  normaliserReferencePrelevement,
  type DepotPrelevement,
  type ResultatPrelevement,
} from './prelevement-service.js';

const TOPIC = 'scpi.versement-programme.prelevement.v1';
const DLQ = 'scpi.versement-programme.prelevement.v1.dlq';
const REFERENCE = 'PRL-TREU-20261205-4HX8QA';

// Scénario « prélèvement effectué » de la story : V-2002, 1 part à 200 €, le 05/12/2026
const effectue = (champs: Record<string, unknown> = {}) => ({
  idMessage: 'm-1',
  idVersement: 'V-2002',
  referencePrelevement: REFERENCE,
  resultat: 'EFFECTUE',
  datePrelevement: '2026-12-05',
  montant: 200,
  nombreParts: 1,
  prixPart: 200,
  dateJouissance: '2027-05-01',
  ...champs,
});

const rejete = (champs: Record<string, unknown> = {}) => ({
  idMessage: 'm-2',
  idVersement: 'V-2002',
  resultat: 'REJETE',
  datePrelevement: '2026-12-05',
  montant: 200,
  codeMotif: 'AM04',
  libelleMotif: 'Provision insuffisante',
  ...champs,
});

function preparer(resultat: ResultatPrelevement = 'effectue') {
  const enregistrer = vi.fn<DepotPrelevement['enregistrer']>().mockResolvedValue(resultat);
  const publier = vi.fn().mockResolvedValue({ topic: DLQ, partition: 0, offset: '0' });
  const { log, lignes } = captureLogs();
  const service = creerPrelevementService({ enregistrer }, { publier }, log);
  const traiter = (valeur: string | null, cle: string | null = 'V-2002') =>
    service.traiter({ topic: TOPIC, cle, valeur });
  return { enregistrer, publier, lignes, traiter };
}

describe('numéro de versement et référence de prélèvement', () => {
  it.each([
    ['V-2002', 2002],
    [' v-7 ', 7],
  ])('%j -> %i', (valeur, id) => {
    expect(idDepuisNumeroVersement(valeur)).toBe(id);
  });

  it.each([[undefined], [2002], ['2002'], ['V-'], ['V-0'], ['V-12a'], ['D-2002']])(
    'numéro invalide %j',
    (valeur) => {
      expect(idDepuisNumeroVersement(valeur)).toBeNull();
    },
  );

  it('référence normalisée (espaces, majuscules)', () => {
    expect(normaliserReferencePrelevement(' prl-treu-20261205-4hx8qa ')).toBe(REFERENCE);
  });

  it.each([
    [null],
    ['SIP-TREU-20261205-4HX8QA'],
    ['PRL-TREU-2026125-4HX8QA'],
    ['PRL-TREU-20261205-0HX8QA'],
  ])('référence invalide %j', (valeur) => {
    expect(normaliserReferencePrelevement(valeur)).toBeNull();
  });
});

describe('lecture d’un résultat de prélèvement', () => {
  it('EFFECTUE : parts, prix, montant et dates', () => {
    expect(lirePrelevement(effectue())).toEqual({
      prelevement: {
        idMessage: 'm-1',
        idVersement: 2002,
        resultat: 'EFFECTUE',
        reference: REFERENCE,
        datePrelevement: '2026-12-05',
        montant: 200,
        nombreParts: 1,
        prixPart: 200,
        dateJouissance: '2027-05-01',
      },
    });
  });

  it('montant au centime près : 3 parts à 202,35 € = 607,05 €', () => {
    expect(
      lirePrelevement(effectue({ nombreParts: 3, prixPart: 202.35, montant: 607.05 })),
    ).toEqual(
      expect.objectContaining({ prelevement: expect.objectContaining({ montant: 607.05 }) }),
    );
  });

  it('REJETE : libellé du motif repris', () => {
    expect(lirePrelevement(rejete())).toEqual({
      prelevement: {
        idMessage: 'm-2',
        idVersement: 2002,
        resultat: 'REJETE',
        datePrelevement: '2026-12-05',
        montant: 200,
        motif: 'Provision insuffisante',
      },
    });
  });

  it.each([[undefined], [''], ['   '], [42]])(
    'REJETE sans libellé (%j) : « Motif non communiqué par la SCPI » (RG5)',
    (libelleMotif) => {
      expect(lirePrelevement(rejete({ libelleMotif }))).toEqual({
        prelevement: expect.objectContaining({ motif: 'Motif non communiqué par la SCPI' }),
      });
    },
  );

  it.each([
    [null, MOTIFS.illisible],
    [effectue({ idMessage: ' ' }), MOTIFS.idMessage],
    [effectue({ idVersement: 'V-9999x' }), MOTIFS.idVersement],
    [effectue({ resultat: 'ANNULE' }), MOTIFS.resultat],
    [effectue({ datePrelevement: '05/12/2026' }), MOTIFS.datePrelevement],
    [effectue({ montant: 0 }), MOTIFS.montant],
    [rejete({ montant: '200' }), MOTIFS.montant],
    [effectue({ referencePrelevement: undefined }), MOTIFS.reference],
    [effectue({ nombreParts: 1.5, montant: 300 }), MOTIFS.nombreParts],
    [effectue({ nombreParts: 0 }), MOTIFS.nombreParts],
    [effectue({ prixPart: -200 }), MOTIFS.prixPart],
    [effectue({ montant: 199 }), MOTIFS.montantIncoherent],
    [effectue({ dateJouissance: undefined }), MOTIFS.dateJouissance],
    [effectue({ dateJouissance: '2026-12-01' }), MOTIFS.jouissanceAvantPrelevement],
  ])('message %j : rejeté (%s)', (json, motif) => {
    expect(lirePrelevement(json)).toEqual({ motif });
  });
});

describe('résultat d’un prélèvement reçu de la SCPI (US-18)', () => {
  it.each([
    ['effectue', effectue(), 'Prélèvement effectué : dossier créé, versement mis à jour'],
    ['rejete', rejete(), 'Prélèvement rejeté : versement mis à jour, aucun dossier'],
  ] as const)('%s : enregistré, rien sur le topic d’erreur', async (resultat, message, msg) => {
    const { enregistrer, publier, lignes, traiter } = preparer(resultat);
    expect(await traiter(JSON.stringify(message))).toBe('traite');
    expect(enregistrer).toHaveBeenCalledWith(
      expect.objectContaining({ idVersement: 2002, resultat: message.resultat }),
      TOPIC,
    );
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({ layer: 'service', msg, resultat, versement: 'V-2002' }),
    );
    // RG : ni IBAN ni motif dans les logs
    expect(JSON.stringify(lignes)).not.toContain('Provision insuffisante');
  });

  // Scénario « doublon »
  it('doublon : ignoré, rien publié', async () => {
    const { publier, lignes, traiter } = preparer('doublon');
    expect(await traiter(JSON.stringify(effectue()))).toBe('doublon');
    expect(publier).not.toHaveBeenCalled();
    expect(lignes).toContainEqual(
      expect.objectContaining({ msg: 'Prélèvement déjà traité, ignoré', resultat: 'doublon' }),
    );
  });

  // Scénario « versement inconnu » ; référence déjà attribuée
  it.each([
    ['versement_inconnu', MOTIFS.versementInconnu],
    ['reference_deja_utilisee', MOTIFS.referenceDejaUtilisee],
  ] as const)('%s : publié sur le topic d’erreur avec le motif', async (resultat, motif) => {
    const { publier, lignes, traiter } = preparer(resultat);
    expect(await traiter(JSON.stringify(effectue()))).toBe('rejete');
    expect(publier).toHaveBeenCalledWith(DLQ, 'V-2002', {
      motif,
      topic: TOPIC,
      rejeteLe: expect.any(String),
      message: effectue(),
    });
    expect(lignes).toContainEqual(
      expect.objectContaining({ level: 'WARN', resultat: 'rejete', motif }),
    );
  });

  it('message invalide : topic d’erreur, rien enregistré (clé absente : « inconnu »)', async () => {
    const { enregistrer, publier, traiter } = preparer();
    expect(await traiter('pas du json', null)).toBe('rejete');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(publier).toHaveBeenCalledWith(DLQ, 'inconnu', {
      motif: MOTIFS.illisible,
      topic: TOPIC,
      rejeteLe: expect.any(String),
      message: 'pas du json',
    });
  });
});
