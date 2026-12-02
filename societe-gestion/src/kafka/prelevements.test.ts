import { describe, expect, it, vi } from 'vitest';
import { depotPrelevementsMemoire } from '../db/depot-memoire.js';
import { ErreurEnvoi, KAFKA_DESACTIVE } from './accuses.js';
import type { MandatRecu } from './boite.js';
import { CODE_MOTIF_DEMO } from './decisions.js';
import {
  ajouterMois,
  creerEnvoiPrelevements,
  echeance,
  referencePrelevement,
} from './prelevements.js';

const TOPICS = {
  prelevement: 'scpi.versement-programme.prelevement.v1',
  mouvement: 'banque.mouvement.v1',
};
const ENVOYE_LE = new Date('2026-12-05T09:00:00Z');
// Mandat du scénario de la story : V-2002, 1 part à 200 € tous les 3 mois sur « Transitions
// Europe » (code TREU), premier prélèvement le 05/12/2026, délai de jouissance 4 mois
const MANDAT: MandatRecu = {
  idVersement: 'V-2002',
  codeScpi: 'TREU',
  nomScpi: 'Transitions Europe',
  nombreParts: 1,
  prixPart: 200,
  montant: 200,
  intervalleMois: 3,
  datePremierPrelevement: '2026-12-05',
  delaiJouissance: 4,
};
// Tirages qui donnent 4HX8QA, puis recommencent
const tirageFixe = () => {
  let i = 0;
  return () => [2, 15, 29, 6, 22, 8][i++ % 6];
};

function preparer(avecKafka = true) {
  const fonction = avecKafka ? vi.fn().mockResolvedValue(undefined) : null;
  const depot = depotPrelevementsMemoire(() => ENVOYE_LE);
  let n = 0;
  const envoi = creerEnvoiPrelevements(
    fonction,
    TOPICS,
    depot,
    (idVersement) => (idVersement === 'V-2002' ? MANDAT : null),
    () => `id-${++n}`,
    tirageFixe(),
  );
  return { publier: fonction, envoi, depot };
}

describe('calendrier du mandat', () => {
  it('même jour, n mois plus tard ; fin de mois ramenée au dernier jour', () => {
    expect(ajouterMois('2026-12-05', 3)).toBe('2027-03-05');
    expect(ajouterMois('2027-01-31', 1)).toBe('2027-02-28');
    expect(ajouterMois('2027-01-31', 2)).toBe('2027-03-31');
  });

  it('échéance n° k depuis le premier prélèvement', () => {
    expect([0, 1, 2].map((k) => echeance(MANDAT, k))).toEqual([
      '2026-12-05',
      '2027-03-05',
      '2027-06-05',
    ]);
  });

  it('référence PRL-<code>-<date du prélèvement>-<6 caractères sans 0, 1, I ni O>', () => {
    expect(referencePrelevement('treu', '2026-12-05', tirageFixe())).toBe(
      'PRL-TREU-20261205-4HX8QA',
    );
    expect(referencePrelevement('TREU', '2026-12-05')).toMatch(
      /^PRL-TREU-20261205-[2-9A-HJ-NP-Z]{6}$/,
    );
  });
});

describe('prélèvements de la SCPI simulée (US-18)', () => {
  it('effectué : message à SCPI Invest, débit pour la banque, enregistré', async () => {
    const { publier, envoi, depot } = preparer();
    const message = await envoi.envoyer('V-2002', 'effectue');
    expect(message).toEqual({
      idMessage: 'id-1',
      idVersement: 'V-2002',
      resultat: 'EFFECTUE',
      datePrelevement: '2026-12-05',
      montant: 200,
      referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
      nombreParts: 1,
      prixPart: 200,
      dateJouissance: '2027-05-01', // 1er du mois suivant (01/01/2027) + 4 mois
    });
    expect(publier).toHaveBeenNthCalledWith(1, TOPICS.prelevement, 'V-2002', message);
    expect(publier).toHaveBeenNthCalledWith(2, TOPICS.mouvement, 'V-2002', {
      idMessage: 'id-2',
      sens: 'DEBIT',
      nature: 'PRELEVEMENT',
      statut: 'EFFECTUE',
      emetteur: 'Transitions Europe',
      montant: 200,
      date: '2026-12-05',
      libelle: 'Versement programmé V-2002',
      motif: null,
    });
    expect(await depot.nombre('V-2002')).toBe(1);
  });

  it('rejeté avec motif, puis échéance suivante : chaque envoi avance d’un intervalle', async () => {
    const { publier, envoi } = preparer();
    await envoi.envoyer('V-2002', 'effectue');
    const rejet = await envoi.envoyer('V-2002', 'rejete', '  Provision insuffisante ');
    expect(rejet).toEqual({
      idMessage: 'id-3',
      idVersement: 'V-2002',
      resultat: 'REJETE',
      datePrelevement: '2027-03-05',
      montant: 200,
      codeMotif: CODE_MOTIF_DEMO,
      libelleMotif: 'Provision insuffisante',
    });
    expect(publier).toHaveBeenLastCalledWith(
      TOPICS.mouvement,
      'V-2002',
      expect.objectContaining({ statut: 'REJETE', motif: 'Provision insuffisante' }),
    );
    expect(await envoi.etat([MANDAT])).toEqual({
      'V-2002': {
        prochaineEcheance: '2027-06-05',
        envoyes: [
          expect.objectContaining({ resultat: 'REJETE', libelleMotif: 'Provision insuffisante' }),
          expect.objectContaining({
            resultat: 'EFFECTUE',
            nombreParts: 1,
            referencePrelevement: 'PRL-TREU-20261205-4HX8QA',
            envoyeLe: ENVOYE_LE.toISOString(),
          }),
        ],
      },
    });
  });

  it('rejeté sans motif : ni code ni libellé (SCPI Invest : « Motif non communiqué »)', async () => {
    const { envoi } = preparer();
    const rejet = await envoi.envoyer('V-2002', 'rejete');
    expect(rejet).not.toHaveProperty('libelleMotif');
    expect(rejet).not.toHaveProperty('codeMotif');
  });

  it('doublon : dernier résultat renvoyé à l’identique, ni débit ni échéance en plus', async () => {
    const { publier, envoi, depot } = preparer();
    const premier = await envoi.envoyer('V-2002', 'effectue');
    publier!.mockClear();
    expect(await envoi.envoyer('V-2002', 'doublon')).toEqual(premier);
    expect(publier).toHaveBeenCalledOnce();
    expect(publier).toHaveBeenCalledWith(TOPICS.prelevement, 'V-2002', premier);
    expect(await depot.nombre('V-2002')).toBe(1);
  });

  it('invalide : sans resultat, ni débit ni enregistrement', async () => {
    const { publier, envoi, depot } = preparer();
    const message = await envoi.envoyer('V-2002', 'invalide');
    expect(message).not.toHaveProperty('resultat');
    expect(publier).toHaveBeenCalledOnce();
    expect(await depot.nombre('V-2002')).toBe(0);
  });

  it('montant arrondi au centime : 3 parts à 202,35 €', async () => {
    const depot = depotPrelevementsMemoire();
    const envoi = creerEnvoiPrelevements(vi.fn(), TOPICS, depot, () => ({
      ...MANDAT,
      nombreParts: 3,
      prixPart: 202.35,
      delaiJouissance: null,
    }));
    expect(await envoi.envoyer('V-2002', 'effectue')).toMatchObject({
      montant: 607.05,
      dateJouissance: '2027-01-01', // délai non communiqué : 0
    });
  });

  it.each([
    [['V-2002x', 'effectue'], 400, 'idVersement attendu au format V-<numéro>.'],
    [['V-2002', 'annule'], 400, 'variante attendue : effectue, rejete, doublon, invalide.'],
    [['V-2002', 'rejete', 'x'.repeat(201)], 400, 'libelleMotif : 200 caractères au plus.'],
    [['V-9999', 'effectue'], 409, 'Mandat absent de la boîte de la SCPI : rien à prélever.'],
    [
      ['V-2002', 'doublon'],
      409,
      'Aucun prélèvement déjà envoyé pour ce versement : rien à renvoyer.',
    ],
  ] as const)('demande %j : erreur %i', async (args, status, message) => {
    const { publier, envoi } = preparer();
    const erreur = await envoi.envoyer(...(args as [unknown, unknown, unknown?])).catch((e) => e);
    expect(erreur).toBeInstanceOf(ErreurEnvoi);
    expect(erreur).toMatchObject({ status, message });
    expect(publier).not.toHaveBeenCalled();
  });

  it('sans Kafka : 503', async () => {
    const { envoi } = preparer(false);
    await expect(envoi.envoyer('V-2002', 'effectue')).rejects.toMatchObject({
      status: 503,
      message: KAFKA_DESACTIVE,
    });
  });

  it('référence déjà prise 5 fois : erreur', async () => {
    const depot = depotPrelevementsMemoire();
    depot.referencePrise = async () => true;
    const envoi = creerEnvoiPrelevements(vi.fn(), TOPICS, depot, () => MANDAT);
    await expect(envoi.envoyer('V-2002', 'effectue')).rejects.toThrow(
      'Référence de prélèvement : aucune référence libre après 5 tirages',
    );
  });
});

describe('dates imposées au prélèvement (US-18, outil de test)', () => {
  it('date de prélèvement et jouissance imposées ; l’échéance suivante avance quand même', async () => {
    const { envoi } = preparer();
    const message = await envoi.envoyer('V-2002', 'effectue', '', {
      datePrelevement: '2026-01-05',
      dateJouissance: '2026-02-01',
    });
    expect(message).toMatchObject({
      datePrelevement: '2026-01-05',
      dateJouissance: '2026-02-01',
      referencePrelevement: 'PRL-TREU-20260105-4HX8QA',
    });
    expect((await envoi.etat([MANDAT]))['V-2002'].prochaineEcheance).toBe('2027-03-05');
  });

  it('seule la date de prélèvement : jouissance calculée depuis elle', async () => {
    const { envoi } = preparer();
    expect(
      await envoi.envoyer('V-2002', 'effectue', '', { datePrelevement: '2026-01-05' }),
    ).toMatchObject({ dateJouissance: '2026-06-01' });
  });

  it.each([
    [{ dateJouissance: '2026-12-01' }, 'dateJouissance : au plus tôt le jour du prélèvement'],
    [{ datePrelevement: '05/01/2026' }, 'datePrelevement : date AAAA-MM-JJ attendue'],
  ])('dates %j : 400', async (dates, message) => {
    const { publier, envoi } = preparer();
    const erreur = await envoi.envoyer('V-2002', 'effectue', '', dates).catch((e) => e);
    expect(erreur).toMatchObject({ status: 400 });
    expect(erreur.message).toContain(message);
    expect(publier).not.toHaveBeenCalled();
  });
});
