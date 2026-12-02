import { describe, expect, it } from 'vitest';
import {
  ajouterJours,
  ajouterMois,
  aujourdhuiParis,
  datePremierPrelevementMin,
  echeanceSuivante,
  echeancier,
  IBAN_INVALIDE,
  INTERVALLE_INVALIDE,
  MANDAT_NON_ACCEPTE,
  messageDate,
  PARCOURS_INVALIDE,
  PARTS_INVALIDES,
  VERSEMENT_NON_DISPONIBLE,
  verifier,
} from './regles.js';

// 17/11/2026 (date du critère d'acceptation), 12 h à Paris
const MAINTENANT = new Date('2026-11-17T11:00:00Z');
const IBAN = 'FR7630006000011234567890189';

const SAISIE = {
  scpiId: 3,
  parcours: 'deja_porteur',
  nombreParts: 1,
  intervalleMois: 3,
  datePremierPrelevement: '2026-12-05',
  iban: 'fr76 3000 6000 0112 3456 7890 189',
  mandatAccepte: true,
};

describe('dates', () => {
  it('jour de Paris : 23 h 30 UTC le 31/12 = 1er janvier', () => {
    expect(aujourdhuiParis(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });

  it('premier prélèvement au plus tôt dans 7 jours (règle 9)', () => {
    expect(datePremierPrelevementMin(MAINTENANT)).toBe('2026-11-24');
    expect(ajouterJours('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('même jour du mois, ramené au dernier jour d’un mois plus court', () => {
    expect(ajouterMois('2026-12-05', 3)).toBe('2027-03-05');
    expect(ajouterMois('2027-01-31', 1)).toBe('2027-02-28');
    expect(ajouterMois('2027-01-31', 2)).toBe('2027-03-31');
    expect(ajouterMois('2027-11-30', 3)).toBe('2028-02-29');
  });
});

describe('échéancier (règle 12)', () => {
  it('1 part à 202 € tous les 3 mois à partir du 05/12/2026 (critère d’acceptation)', () => {
    expect(echeancier('2026-12-05', 3, 202)).toEqual({
      echeances: ['2026-12-05', '2027-03-05', '2027-06-05'],
      nombreSur12Mois: 4,
      totalSur12Mois: 808,
    });
  });

  it.each([
    [1, 12],
    [5, 3],
    [7, 2],
    [12, 1],
  ])('intervalle de %i mois : %i échéances sur 12 mois', (intervalle, nombre) => {
    expect(echeancier('2027-01-10', intervalle, 200.5).nombreSur12Mois).toBe(nombre);
  });
});

describe('contrôle de la saisie', () => {
  it('saisie valide : IBAN nettoyé', () => {
    expect(verifier(SAISIE, MAINTENANT)).toEqual({
      saisie: {
        scpiId: 3,
        parcours: 'deja_porteur',
        partsInitiales: null,
        nombreParts: 1,
        intervalleMois: 3,
        datePremierPrelevement: '2026-12-05',
        iban: IBAN,
      },
    });
  });

  it('première souscription : parts initiales obligatoires (Q14)', () => {
    const premiere = { ...SAISIE, parcours: 'premiere_souscription' };
    expect(verifier(premiere, MAINTENANT)).toEqual({
      erreurs: { partsInitiales: PARTS_INVALIDES },
    });
    expect(verifier({ ...premiere, partsInitiales: '5' }, MAINTENANT)).toMatchObject({
      saisie: { partsInitiales: 5 },
    });
  });

  it('tous les messages, champ par champ', () => {
    expect(
      verifier(
        {
          scpiId: 'x',
          parcours: 'autre',
          nombreParts: 1.5,
          intervalleMois: 13,
          datePremierPrelevement: '2026-11-23',
          iban: 'FR7630006000011234567890188',
          mandatAccepte: 'oui',
        },
        MAINTENANT,
      ),
    ).toEqual({
      erreurs: {
        scpiId: VERSEMENT_NON_DISPONIBLE,
        parcours: PARCOURS_INVALIDE,
        nombreParts: PARTS_INVALIDES,
        intervalleMois: INTERVALLE_INVALIDE,
        datePremierPrelevement: messageDate('2026-11-24'),
        iban: IBAN_INVALIDE,
        mandat: MANDAT_NON_ACCEPTE,
      },
    });
  });

  it.each([0, '0', '', null, -1])('nombre de parts %s refusé', (nombreParts) => {
    expect(verifier({ ...SAISIE, nombreParts }, MAINTENANT)).toEqual({
      erreurs: { nombreParts: PARTS_INVALIDES },
    });
  });

  it.each([0, 13, 2.5, 'trois'])('intervalle %s refusé', (intervalleMois) => {
    expect(verifier({ ...SAISIE, intervalleMois }, MAINTENANT)).toEqual({
      erreurs: { intervalleMois: INTERVALLE_INVALIDE },
    });
  });

  it.each(['2026-02-30', '05/12/2026', 12])('date %s refusée', (datePremierPrelevement) => {
    expect(verifier({ ...SAISIE, datePremierPrelevement }, MAINTENANT)).toEqual({
      erreurs: { datePremierPrelevement: messageDate('2026-11-24') },
    });
  });

  it('date exactement dans 7 jours acceptée', () => {
    expect(
      verifier({ ...SAISIE, datePremierPrelevement: '2026-11-24' }, MAINTENANT),
    ).toHaveProperty('saisie');
  });

  it('message de date au format JJ/MM/AAAA', () => {
    expect(messageDate('2026-11-24')).toBe(
      'Choisissez une date de premier prélèvement à partir du 24/11/2026.',
    );
  });
});

describe('échéance suivante après un prélèvement (US-18, règles 3 et 5)', () => {
  it('avance d’un intervalle : 05/12/2026 tous les 3 mois -> 05/03/2027', () => {
    expect(echeanceSuivante('2026-12-05', 3, '2026-12-05')).toBe('2027-03-05');
    expect(echeanceSuivante('2026-12-05', 3, '2027-03-05')).toBe('2027-06-05');
  });

  it('fin de mois : recalculée depuis le premier prélèvement (31/03, pas 28/03)', () => {
    expect(echeanceSuivante('2027-01-31', 1, '2027-01-31')).toBe('2027-02-28');
    expect(echeanceSuivante('2027-01-31', 1, '2027-02-28')).toBe('2027-03-31');
  });
});
