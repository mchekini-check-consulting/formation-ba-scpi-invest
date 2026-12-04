import { describe, expect, it } from 'vitest';
import {
  aujourdhuiParis,
  chiffresSeulement,
  consignesProchaineEtape,
  etapesFrise,
  STATUTS,
  texteProchaineEtape,
  evaluer,
  formaterDate,
  libelleStatut,
  libelleType,
  messageMinimum,
  PARTS_INVALIDES,
  partsInitiales,
  PRIX_INCONNU,
  DUREE_A_CHOISIR,
  dureesProposees,
  libelleDuree,
  prixPartChoisi,
  typePropose,
} from './demande.js';

// SCPI du critère d'acceptation : part à 200 €, minimum 1 000 € (5 parts)
const FICHE = { prixPart: { annee: 2026, valeur: 200 }, minimum: 1000, minimumParts: 5 };
const espaces = (t) => t.replace(/[  ]/g, ' ');

describe('règles de saisie de l’écran Investir (US-11)', () => {
  it('scénario « saisie d’un nombre non entier impossible » : 2 , 5 -> 25', () => {
    expect(chiffresSeulement('2,5')).toBe('25');
    expect(chiffresSeulement('2.5')).toBe('25');
    expect(chiffresSeulement('-3a')).toBe('3');
    expect(chiffresSeulement('007')).toBe('7');
    expect(chiffresSeulement('0')).toBe('0');
    expect(chiffresSeulement('')).toBe('');
  });

  it('scénario « demande valide » : 5 parts -> 1 000 €, minimum atteint', () => {
    expect(evaluer('5', FICHE)).toEqual({
      nombre: 5,
      prix: 200,
      montant: 1000,
      erreur: '',
      minimumAtteint: true,
      progression: 100,
    });
  });

  it('scénario « minimum non atteint » : 4 parts -> message de la story', () => {
    const evaluation = evaluer('4', FICHE);
    expect(evaluation.montant).toBe(800);
    expect(evaluation.minimumAtteint).toBe(false);
    expect(evaluation.progression).toBe(80);
    expect(espaces(evaluation.erreur)).toBe(
      'Le minimum à investir pour cette SCPI est de 1 000 €, soit 5 parts.',
    );
  });

  it.each(['0', ''])(
    'scénario « nombre de parts à zéro » (« %s ») : message de la règle 2',
    (p) => {
      expect(evaluer(p, FICHE)).toMatchObject({ nombre: 0, montant: 0, erreur: PARTS_INVALIDES });
    },
  );

  it('au-delà du minimum : jauge plafonnée à 100 %', () => {
    expect(evaluer('12', FICHE)).toMatchObject({ montant: 2400, progression: 100 });
  });

  it('SCPI sans minimum connu : pas de contrôle ni de jauge', () => {
    expect(evaluer('1', { ...FICHE, minimum: null, minimumParts: null })).toMatchObject({
      erreur: '',
      minimumAtteint: true,
      progression: null,
    });
  });

  it('prix de part inconnu : validation impossible', () => {
    expect(evaluer('5', { ...FICHE, prixPart: null })).toMatchObject({
      montant: 0,
      erreur: PRIX_INCONNU,
    });
  });

  it('prix décimal : montant arrondi au centime', () => {
    expect(evaluer('3', { ...FICHE, prixPart: { valeur: 210.15 } }).montant).toBe(630.45);
  });

  it('nombre de parts proposé : celui du minimum, 1 sans minimum', () => {
    expect(partsInitiales(FICHE)).toBe('5');
    expect(partsInitiales({ ...FICHE, minimumParts: null })).toBe('1');
  });

  it('libellés et date', () => {
    expect(libelleType('nue_propriete')).toBe('Nue-propriété');
    expect(libelleType('inconnu')).toBe('inconnu');
    expect(libelleStatut('demande_envoyee')).toBe('Demande envoyée');
    expect(libelleStatut('autre')).toBe('autre');
    expect(formaterDate('2026-11-24T10:00:00.000Z')).toBe('24/11/2026');
    expect(espaces(messageMinimum(FICHE))).toContain('1 000 €, soit 5 parts');
    // AN-47 : Mistral Sélection, minimum 180 € = 1 part -> singulier
    expect(espaces(messageMinimum({ prixPart: { valeur: 180 }, minimum: 180 }))).toContain(
      '180 €, soit 1 part.',
    );
  });
});

describe('frise du suivi (US-16, règle 2)', () => {
  const etats = (statut) => etapesFrise(statut).map((e) => `${e.id}:${e.etat}`);

  it('parcours normal : étapes avant le statut franchies, après à venir', () => {
    expect(etats('demande_recue')).toEqual([
      'demande_envoyee:franchie',
      'demande_recue:en_cours',
      'acceptee_attente_paiement:a_venir',
      'investissement_actif:a_venir',
    ]);
  });

  it('dossier refusé : la frise s’arrête à « Refusée »', () => {
    expect(etapesFrise('refusee').map((e) => e.libelle)).toEqual([
      'Demande envoyée',
      'Demande reçue',
      'Refusée',
    ]);
    expect(etats('refusee').at(-1)).toBe('refusee:en_cours');
  });

  it('statut inconnu : toutes les étapes à venir', () => {
    expect(etapesFrise('autre').every((e) => e.etat === 'a_venir')).toBe(true);
  });

  it('AN-46 : décision sans accusé de réception, « Demande reçue » n’est pas franchie', () => {
    const ids = (dossier) => etapesFrise(dossier).map((e) => e.id);
    expect(ids({ statut: 'refusee', accuseReceptionLe: null })).toEqual([
      'demande_envoyee',
      'refusee',
    ]);
    expect(ids({ statut: 'refusee', accuseReceptionLe: '2026-11-25T09:00:00Z' })).toEqual([
      'demande_envoyee',
      'demande_recue',
      'refusee',
    ]);
    expect(ids({ statut: 'acceptee_attente_paiement', accuseReceptionLe: null })).toEqual([
      'demande_envoyee',
      'acceptee_attente_paiement',
      'investissement_actif',
    ]);
    // Pas encore décidé : « Demande reçue » reste une étape à venir
    expect(ids({ statut: 'demande_envoyee', accuseReceptionLe: null })).toHaveLength(4);
  });
});

describe('AN-50 : date d’entrée en jouissance passée ou à venir', () => {
  const actif = (jouissanceLe) => ({ statut: 'investissement_actif', jouissanceLe });

  it('libellé du statut actif', () => {
    expect(STATUTS.investissement_actif).toBe('Paiement reçu, investissement actif');
  });

  it('jouissance à venir : « à partir du … »', () => {
    expect(consignesProchaineEtape(actif('2027-04-01'), '2026-12-04')[0]).toContain(
      'à partir du 01/04/2027',
    );
  });

  it('jouissance passée ou du jour : « depuis le … »', () => {
    expect(consignesProchaineEtape(actif('2026-12-01'), '2026-12-04')[0]).toContain(
      'depuis le 01/12/2026',
    );
    expect(consignesProchaineEtape(actif('2026-12-04'), '2026-12-04')[0]).toContain(
      'depuis le 04/12/2026',
    );
  });

  it('jouissance inconnue : texte général ; autres statuts inchangés', () => {
    expect(consignesProchaineEtape(actif(null), '2026-12-04')[0]).toBe(
      'Vos parts sont à votre nom depuis la date d’entrée en jouissance.',
    );
    expect(consignesProchaineEtape({ statut: 'refusee' })).toHaveLength(3);
  });

  it('jour d’aujourd’hui à Paris (AAAA-MM-JJ)', () => {
    expect(aujourdhuiParis(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
});

describe('textes du suivi (correction de l’US-16)', () => {
  it('un texte Prochaine étape par statut, vide si inconnu', () => {
    expect(texteProchaineEtape('acceptee_attente_paiement')).toContain('acceptée');
    expect(texteProchaineEtape('autre')).toBe('');
  });

  it('des étapes numérotées pour chaque statut, aucune si inconnu', () => {
    for (const statut of Object.keys(STATUTS)) {
      expect(texteProchaineEtape(statut)).not.toBe('');
      expect(consignesProchaineEtape(statut).length).toBeGreaterThan(0);
    }
    expect(consignesProchaineEtape('acceptee_attente_paiement')[1]).toBe(
      'Indiquez la référence du virement dans son libellé.',
    );
    expect(consignesProchaineEtape('autre')).toEqual([]);
  });
});

// Correction US-11 : durée du démembrement et prix après décote
describe('démembrement (correction US-11)', () => {
  const DEMEMBREE = {
    ...FICHE,
    durees: [
      { duree: 5, prixNuePropriete: 160, prixUsufruit: 40 },
      { duree: 10, prixNuePropriete: 130, prixUsufruit: 70 },
    ],
  };

  it('types proposés : pleine propriété toujours, démembrement seulement avec des durées', () => {
    expect(typePropose(FICHE, 'pleine_propriete')).toBe(true);
    expect(typePropose(FICHE, 'nue_propriete')).toBe(false);
    expect(typePropose(DEMEMBREE, 'usufruit')).toBe(true);
    expect(dureesProposees(FICHE)).toEqual([]);
  });

  it('prix d’une part selon le type et la durée', () => {
    expect(prixPartChoisi(DEMEMBREE, 'pleine_propriete', 10)).toBe(200);
    expect(prixPartChoisi(DEMEMBREE, 'nue_propriete', 10)).toBe(130);
    expect(prixPartChoisi(DEMEMBREE, 'usufruit', 5)).toBe(40);
    expect(prixPartChoisi(DEMEMBREE, 'usufruit', 7)).toBeNull();
    expect(prixPartChoisi({ ...FICHE, prixPart: null })).toBeNull();
  });

  it('montant après décote, minimum comparé au montant payé', () => {
    expect(evaluer('8', DEMEMBREE, 'nue_propriete', 10)).toMatchObject({
      prix: 130,
      montant: 1040,
      erreur: '',
    });
    const refus = evaluer('7', DEMEMBREE, 'nue_propriete', 10);
    expect(refus.montant).toBe(910);
    expect(espaces(refus.erreur)).toBe(
      'Le minimum à investir pour cette SCPI est de 1 000 €, soit 8 parts.',
    );
  });

  it('durée non choisie : message', () => {
    expect(evaluer('8', DEMEMBREE, 'usufruit', null).erreur).toBe(DUREE_A_CHOISIR);
  });

  it('libellé de durée', () => {
    expect(libelleDuree(1)).toBe('1 an');
    expect(libelleDuree(10)).toBe('10 ans');
  });
});
