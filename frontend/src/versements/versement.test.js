import { describe, expect, it } from 'vitest';
import {
  ajouterMois,
  demande,
  echeancier,
  evaluer,
  formaterDate,
  formaterIban,
  IBAN_INVALIDE,
  ibanValide,
  INTERVALLE_INVALIDE,
  libelleIntervalle,
  libelleParts,
  MANDAT_NON_ACCEPTE,
  PARTS_INVALIDES,
  parcoursInitial,
  PRIX_INCONNU,
  SCPI_A_CHOISIR,
  VERSEMENT_NON_DISPONIBLE,
} from './versement.js';

const IBAN = 'FR76 3000 6000 0112 3456 7890 189';
const TRANSITIONS = {
  id: 2,
  nom: 'Transitions Europe',
  prixPart: 200,
  minimum: 1000,
  versementProgramme: true,
  detientDesParts: false,
};
const SAISIE = {
  parcours: 'deja_porteur',
  partsInitiales: '5',
  nombreParts: '1',
  intervalle: '3',
  date: '2026-12-05',
  iban: IBAN,
  mandat: true,
};
const MIN = '2026-11-24';
const sansInsecable = (t) => t.replace(/\s/g, ' ');

describe('règles de l’écran Programmer un versement (US-17)', () => {
  it('parcours présélectionné selon la détention (règle 3)', () => {
    expect(parcoursInitial({ detientDesParts: true })).toBe('deja_porteur');
    expect(parcoursInitial({ detientDesParts: false })).toBe('premiere_souscription');
    expect(parcoursInitial(null)).toBe('premiere_souscription');
  });

  it('échéancier : 3 échéances et total sur 12 mois (règle 12)', () => {
    expect(echeancier('2026-12-05', 3, 202)).toEqual({
      echeances: ['2026-12-05', '2027-03-05', '2027-06-05'],
      nombreSur12Mois: 4,
      totalSur12Mois: 808,
    });
    expect(ajouterMois('2027-01-31', 1)).toBe('2027-02-28');
  });

  it('IBAN : clé contrôlée, groupes de 4', () => {
    expect(ibanValide(IBAN)).toBe(true);
    expect(ibanValide('FR7630006000011234567890188')).toBe(false);
    expect(ibanValide('FR76')).toBe(false);
    expect(formaterIban('fr7630006000011234567890189')).toBe(IBAN);
  });

  it('libellés', () => {
    expect(formaterDate('2026-12-05')).toBe('05/12/2026');
    expect(libelleIntervalle(1)).toBe('tous les mois');
    expect(libelleIntervalle(3)).toBe('tous les 3 mois');
    expect(libelleParts(1)).toBe('1 part');
    expect(libelleParts(5)).toBe('5 parts');
  });

  it('saisie valide : montant, échéancier', () => {
    const resultat = evaluer(SAISIE, { ...TRANSITIONS, prixPart: 202 }, MIN);
    expect(resultat).toMatchObject({ valide: true, erreurs: {}, montant: 202 });
    expect(resultat.echeancier.totalSur12Mois).toBe(808);
  });

  it('SCPI absente, sans versement programmé, sans prix', () => {
    expect(evaluer(SAISIE, null, MIN).erreurs.scpi).toBe(SCPI_A_CHOISIR);
    expect(evaluer(SAISIE, { ...TRANSITIONS, versementProgramme: false }, MIN).erreurs.scpi).toBe(
      VERSEMENT_NON_DISPONIBLE,
    );
    expect(evaluer(SAISIE, { ...TRANSITIONS, prixPart: null }, MIN).erreurs.scpi).toBe(
      PRIX_INCONNU,
    );
  });

  it('première souscription : minimum de la SCPI (scénario 4 parts)', () => {
    const premiere = { ...SAISIE, parcours: 'premiere_souscription' };
    expect(evaluer({ ...premiere, partsInitiales: '5' }, TRANSITIONS, MIN)).toMatchObject({
      valide: true,
      montantInitial: 1000,
    });
    expect(
      sansInsecable(
        evaluer({ ...premiere, partsInitiales: '4' }, TRANSITIONS, MIN).erreurs.partsInitiales,
      ),
    ).toBe('Le minimum à investir pour cette SCPI est de 1 000 €, soit 5 parts.');
    expect(
      evaluer({ ...premiere, partsInitiales: '' }, TRANSITIONS, MIN).erreurs.partsInitiales,
    ).toBe(PARTS_INVALIDES);
  });

  it('un message par champ en erreur', () => {
    const {
      erreurs,
      valide,
      echeancier: calendrier,
    } = evaluer(
      {
        ...SAISIE,
        nombreParts: '0',
        intervalle: '13',
        date: '2026-11-23',
        iban: 'FR00',
        mandat: false,
      },
      TRANSITIONS,
      MIN,
    );
    expect(valide).toBe(false);
    expect(calendrier).toBeNull();
    expect(erreurs).toEqual({
      nombreParts: PARTS_INVALIDES,
      intervalle: INTERVALLE_INVALIDE,
      date: 'Choisissez une date de premier prélèvement à partir du 24/11/2026.',
      iban: IBAN_INVALIDE,
      mandat: MANDAT_NON_ACCEPTE,
    });
  });

  it('corps de la demande envoyée au backend', () => {
    expect(demande(TRANSITIONS, SAISIE)).toEqual({
      scpiId: 2,
      parcours: 'deja_porteur',
      partsInitiales: null,
      nombreParts: 1,
      intervalleMois: 3,
      datePremierPrelevement: '2026-12-05',
      iban: 'FR7630006000011234567890189',
      mandatAccepte: true,
    });
    expect(
      demande(TRANSITIONS, { ...SAISIE, parcours: 'premiere_souscription' }).partsInitiales,
    ).toBe(5);
  });
});
