import { describe, expect, it, vi } from 'vitest';
import { depotRevenusMemoire } from '../db/depot-memoire.js';
import { KAFKA_DESACTIVE } from './accuses.js';
import { calculer, creerVersementRevenus, libellePeriode, type Placement } from './revenus.js';

const TOPICS = { distribution: 'scpi.revenus.distribution.v1', mouvement: 'banque.mouvement.v1' };
// Versés le 15/01/2027 à 10 h, heure de Paris
const MAINTENANT = new Date('2027-01-15T09:00:00Z');
// T4 2026 sur « Transitions Europe » : 2,50 € par part pour le trimestre
const DEMANDE = {
  codeScpi: 'TREU',
  periodeDebut: '2026-10',
  periodeFin: '2026-12',
  montantParPart: 2.5,
};

const placement = (champs: Partial<Placement> = {}): Placement => ({
  referencePaiement: 'SIP-TREU-20260601-4HX8QA',
  origine: 'BS-2026-001015',
  codeScpi: 'TREU',
  nomScpi: 'Transitions Europe',
  type: 'PLEINE_PROPRIETE',
  nombreParts: 5,
  dateJouissance: '2026-09-01',
  dureeDemembrement: null,
  ...champs,
});

describe('calcul des revenus d’un placement', () => {
  it('pleine propriété en jouissance tout le trimestre : parts × montant par part', () => {
    expect(calculer(placement(), DEMANDE)).toMatchObject({
      moisEnJouissance: 3,
      montant: 12.5,
      statut: 'a_verser',
    });
  });

  it('jouissance en cours de période : au prorata des mois (01/11 -> 2 mois sur 3)', () => {
    expect(calculer(placement({ dateJouissance: '2026-11-01' }), DEMANDE)).toMatchObject({
      moisEnJouissance: 2,
      montant: 8.33,
      statut: 'a_verser',
    });
  });

  it('jouissance après la période : hors jouissance, rien', () => {
    expect(calculer(placement({ dateJouissance: '2027-05-01' }), DEMANDE)).toMatchObject({
      moisEnJouissance: 0,
      montant: 0,
      statut: 'hors_jouissance',
    });
  });

  it('nue-propriété : jamais de revenus', () => {
    expect(calculer(placement({ type: 'NUE_PROPRIETE' }), DEMANDE)).toMatchObject({
      montant: 0,
      statut: 'nue_propriete',
    });
  });

  it('usufruit : seulement les mois du démembrement (5 ans depuis le 01/11/2021)', () => {
    const usufruit = placement({
      type: 'USUFRUIT',
      dateJouissance: '2021-11-01',
      dureeDemembrement: 5,
    });
    expect(calculer(usufruit, DEMANDE)).toMatchObject({ moisEnJouissance: 1, montant: 4.17 });
    expect(calculer({ ...usufruit, dureeDemembrement: 10 }, DEMANDE)).toMatchObject({
      moisEnJouissance: 3,
      montant: 12.5,
    });
  });

  it('libellé de la période', () => {
    expect(libellePeriode('2026-10', '2026-12')).toBe('oct. 2026 – déc. 2026');
    expect(libellePeriode('2026-12', '2026-12')).toBe('déc. 2026');
  });
});

function preparer(placements: Placement[], avecKafka = true) {
  const publier = avecKafka ? vi.fn().mockResolvedValue(undefined) : null;
  const depot = depotRevenusMemoire(() => MAINTENANT);
  let n = 0;
  const versement = creerVersementRevenus(
    publier,
    TOPICS,
    depot,
    async () => placements,
    () => `id-${++n}`,
    () => MAINTENANT,
  );
  return { publier, depot, versement };
}

const PROGRAMME = placement({
  referencePaiement: 'PRL-TREU-20261205-4HX8QA',
  origine: 'V-2002',
  nombreParts: 1,
  dateJouissance: '2027-05-01',
});
const NUE = placement({ referencePaiement: 'SIP-TREU-20260601-5JK9RB', type: 'NUE_PROPRIETE' });
const AUTRE_SCPI = placement({ referencePaiement: 'SIP-COME-20260601-4HX8QA', codeScpi: 'COME' });

describe('versement des revenus par la SCPI simulée (US-18)', () => {
  it('aperçu : une ligne par placement de la SCPI choisie, rien n’est envoyé', async () => {
    const { publier, versement } = preparer([placement(), PROGRAMME, NUE, AUTRE_SCPI]);
    const { lignes, envoyes } = await versement.envoyer({ ...DEMANDE, variante: 'apercu' });
    expect(lignes.map((l) => [l.origine, l.statut, l.montant])).toEqual([
      ['BS-2026-001015', 'a_verser', 12.5],
      ['V-2002', 'hors_jouissance', 0],
      ['BS-2026-001015', 'nue_propriete', 0],
    ]);
    expect(envoyes).toEqual([]);
    expect(publier).not.toHaveBeenCalled();
  });

  it('verser : message à SCPI Invest et crédit pour la banque ; une seule fois par période', async () => {
    const { publier, versement, depot } = preparer([placement(), NUE]);
    const { lignes, envoyes } = await versement.envoyer({ ...DEMANDE, variante: 'verser' });
    const message = {
      idMessage: 'id-1',
      referencePaiement: 'SIP-TREU-20260601-4HX8QA',
      codeSCPI: 'TREU',
      periodeDebut: '2026-10',
      periodeFin: '2026-12',
      montantParPart: 2.5,
      nombreParts: 5,
      moisEnJouissance: 3,
      montant: 12.5,
      dateVersement: '2027-01-15',
    };
    expect(envoyes).toEqual([message]);
    expect(lignes[0].statut).toBe('deja_verse');
    expect(publier).toHaveBeenNthCalledWith(
      1,
      TOPICS.distribution,
      'SIP-TREU-20260601-4HX8QA',
      message,
    );
    expect(publier).toHaveBeenNthCalledWith(2, TOPICS.mouvement, 'SIP-TREU-20260601-4HX8QA', {
      idMessage: 'id-2',
      sens: 'CREDIT',
      nature: 'REVENUS',
      statut: 'EFFECTUE',
      emetteur: 'Transitions Europe',
      montant: 12.5,
      date: '2027-01-15',
      libelle: 'Revenus oct. 2026 – déc. 2026 — BS-2026-001015',
      motif: null,
    });
    expect(await depot.liste()).toEqual([
      expect.objectContaining({ referencePaiement: 'SIP-TREU-20260601-4HX8QA', montant: 12.5 }),
    ]);

    // Période qui recoupe (décembre déjà payé) : déjà versé ; période suivante : à verser
    const recoupe = await versement.envoyer({
      ...DEMANDE,
      periodeDebut: '2026-12',
      periodeFin: '2027-02',
      variante: 'apercu',
    });
    expect(recoupe.lignes[0].statut).toBe('deja_verse');
    const suivante = await versement.envoyer({
      ...DEMANDE,
      periodeDebut: '2027-01',
      periodeFin: '2027-03',
      variante: 'apercu',
    });
    expect(suivante.lignes[0].statut).toBe('a_verser');

    // Second clic sur la même période : déjà versé, rien à payer
    const apercu = await versement.envoyer({ ...DEMANDE, variante: 'apercu' });
    expect(apercu.lignes[0].statut).toBe('deja_verse');
    await expect(versement.envoyer({ ...DEMANDE, variante: 'verser' })).rejects.toMatchObject({
      status: 409,
      message: 'Aucun placement à payer sur cette période.',
    });
  });

  it('doublon : dernier versement renvoyé à l’identique ; sans versement : 409', async () => {
    const { publier, versement } = preparer([placement()]);
    await expect(versement.envoyer({ variante: 'doublon' })).rejects.toMatchObject({
      status: 409,
      message: 'Aucun revenu déjà versé : rien à renvoyer.',
    });
    const { envoyes } = await versement.envoyer({ ...DEMANDE, variante: 'verser' });
    publier!.mockClear();
    expect((await versement.envoyer({ variante: 'doublon' })).envoyes).toEqual(envoyes);
    expect(publier).toHaveBeenCalledOnce();
    expect(publier).toHaveBeenCalledWith(
      TOPICS.distribution,
      envoyes[0].referencePaiement,
      envoyes[0],
    );
  });

  it('invalide : sans referencePaiement, ni crédit ni enregistrement', async () => {
    const { publier, versement, depot } = preparer([placement()]);
    const { envoyes } = await versement.envoyer({ ...DEMANDE, variante: 'invalide' });
    expect(envoyes[0]).not.toHaveProperty('referencePaiement');
    expect(publier).toHaveBeenCalledOnce();
    expect(await depot.liste()).toEqual([]);
    const vide = preparer([]);
    await expect(
      vide.versement.envoyer({ ...DEMANDE, variante: 'invalide' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    [{ variante: 'tout' }, 'variante attendue : apercu, verser, doublon, invalide.'],
    [{ ...DEMANDE, codeScpi: ' ', variante: 'apercu' }, 'codeScpi attendu.'],
    [
      { ...DEMANDE, periodeDebut: '2026-13', variante: 'apercu' },
      'periodeDebut attendue au format AAAA-MM.',
    ],
    [
      { ...DEMANDE, periodeFin: '12/2026', variante: 'apercu' },
      'periodeFin attendue au format AAAA-MM.',
    ],
    [
      { ...DEMANDE, periodeFin: '2026-09', variante: 'apercu' },
      'Période de 1 à 12 mois, fin au plus tôt au début.',
    ],
    [
      { ...DEMANDE, periodeFin: '2027-10', variante: 'apercu' },
      'Période de 1 à 12 mois, fin au plus tôt au début.',
    ],
    [
      { ...DEMANDE, montantParPart: 0, variante: 'apercu' },
      'montantParPart : nombre entre 0 et 1000 €.',
    ],
    [
      { ...DEMANDE, montantParPart: '2', variante: 'apercu' },
      'montantParPart : nombre entre 0 et 1000 €.',
    ],
  ])('demande %j : 400', async (corps, message) => {
    const { versement } = preparer([placement()]);
    await expect(versement.envoyer(corps)).rejects.toMatchObject({ status: 400, message });
  });

  it('code SCPI en minuscules : accepté', async () => {
    const { versement } = preparer([placement()]);
    const { lignes } = await versement.envoyer({
      ...DEMANDE,
      codeScpi: 'treu',
      variante: 'apercu',
    });
    expect(lignes).toHaveLength(1);
  });

  it.each(['verser', 'invalide', 'doublon'])('sans Kafka (%s) : 503', async (variante) => {
    const { versement } = preparer([placement()], false);
    await expect(versement.envoyer({ ...DEMANDE, variante })).rejects.toMatchObject({
      status: 503,
      message: KAFKA_DESACTIVE,
    });
  });

  it('état : SCPI du registre (triées, sans doublon), revenus déjà versés', async () => {
    const { versement } = preparer([placement(), PROGRAMME, AUTRE_SCPI]);
    await versement.envoyer({ ...DEMANDE, variante: 'verser' });
    expect(await versement.etat()).toEqual({
      scpis: [
        { code: 'COME', nom: 'Transitions Europe', placements: ['BS-2026-001015'] },
        { code: 'TREU', nom: 'Transitions Europe', placements: ['BS-2026-001015', 'V-2002'] },
      ],
      envoyes: [expect.objectContaining({ codeScpi: 'TREU', periodeDebut: '2026-10' })],
    });
  });
});

describe('date de versement imposée (US-18, outil de test)', () => {
  it('date choisie dans le message et le crédit ; invalide : 400', async () => {
    const { publier, versement } = preparer([placement()]);
    const { envoyes } = await versement.envoyer({
      ...DEMANDE,
      dateVersement: '2026-04-10',
      variante: 'verser',
    });
    expect(envoyes[0].dateVersement).toBe('2026-04-10');
    expect(publier).toHaveBeenLastCalledWith(
      TOPICS.mouvement,
      expect.any(String),
      expect.objectContaining({ date: '2026-04-10' }),
    );
    await expect(
      versement.envoyer({ ...DEMANDE, dateVersement: 'demain', variante: 'apercu' }),
    ).resolves.toBeTruthy(); // l'aperçu n'envoie rien : la date n'est pas lue
    await expect(
      versement.envoyer({
        ...DEMANDE,
        periodeDebut: '2027-01',
        periodeFin: '2027-01',
        dateVersement: 'demain',
        variante: 'verser',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
