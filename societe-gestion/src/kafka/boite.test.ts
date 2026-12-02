import { describe, expect, it } from 'vitest';
import { creerBoite } from './boite.js';

const dossier = (idMessage: string, idDossier: string) =>
  JSON.stringify({ idMessage, idDossier, investisseur: { nom: 'Martin' } });

describe('boîte de réception de la société de gestion', () => {
  it('garde chaque message, du plus récent au plus ancien, avec sa position Kafka', () => {
    const boite = creerBoite();
    boite.ajouter({
      partition: 0,
      offset: 0n,
      cle: 'BS-2026-000001',
      valeur: dossier('a', 'BS-2026-000001'),
      horodatage: 1795700000000n,
    });
    boite.ajouter({
      partition: 0,
      offset: 1n,
      cle: 'BS-2026-000002',
      valeur: dossier('b', 'BS-2026-000002'),
      horodatage: 1795700060000n,
    });

    const liste = boite.liste();
    expect(liste.map((m) => m.cle)).toEqual(['BS-2026-000002', 'BS-2026-000001']);
    expect(liste[1]).toEqual({
      partition: 0,
      offset: '0',
      cle: 'BS-2026-000001',
      recuLe: new Date(1795700000000).toISOString(),
      doublon: false,
      invalide: false,
      message: { idMessage: 'a', idDossier: 'BS-2026-000001', investisseur: { nom: 'Martin' } },
    });
    expect(boite.compteurs()).toEqual({ lus: 2, doublons: 0, invalides: 0 });
  });

  it('même idMessage reçu une 2e fois : marqué doublon (règle C3)', () => {
    const boite = creerBoite();
    boite.ajouter({ partition: 0, offset: 0, valeur: dossier('a', 'BS-2026-000001') });
    boite.ajouter({ partition: 0, offset: 1, valeur: dossier('a', 'BS-2026-000001') });
    expect(boite.liste().map((m) => m.doublon)).toEqual([true, false]);
    expect(boite.compteurs().doublons).toBe(1);
  });

  it('même position relue après une reprise : gardée une seule fois', () => {
    const boite = creerBoite();
    boite.ajouter({ partition: 0, offset: 3, valeur: dossier('a', 'BS-2026-000001') });
    boite.ajouter({ partition: 0, offset: 3, valeur: dossier('a', 'BS-2026-000001') });
    expect(boite.liste()).toHaveLength(1);
    expect(boite.compteurs()).toEqual({ lus: 1, doublons: 0, invalides: 0 });
  });

  it.each([['pas du json'], ['[1,2]'], ['42'], [null]])(
    'valeur illisible (%s) : invalide, texte brut gardé',
    (valeur) => {
      const boite = creerBoite();
      boite.ajouter({ partition: 0, offset: 0, valeur });
      expect(boite.liste()[0]).toMatchObject({
        invalide: true,
        message: null,
        brut: valeur ?? '',
        recuLe: null,
        cle: null,
      });
      expect(boite.compteurs().invalides).toBe(1);
    },
  );

  it('au plus N messages : les plus anciens sortent', () => {
    const boite = creerBoite(2);
    for (const offset of [0, 1, 2])
      boite.ajouter({ partition: 0, offset, valeur: dossier(`m${offset}`, 'BS-2026-000001') });
    expect(boite.liste().map((m) => m.offset)).toEqual(['2', '1']);
    expect(boite.compteurs().lus).toBe(3);
  });
});

describe('dossier reçu, repris à l’acceptation (US-15)', () => {
  const recu = (offset: number, champs: Record<string, unknown>) => ({
    partition: 0,
    offset,
    valeur: JSON.stringify({ idDossier: 'BS-2026-001015', codeSCPI: 'COME', ...champs }),
  });

  it('code SCPI, montant et délai de jouissance du dossier le plus récent', () => {
    const boite = creerBoite();
    boite.ajouter(recu(0, { idMessage: 'a', montant: 1000, delaiJouissance: 3 }));
    boite.ajouter(recu(1, { idMessage: 'b', montant: 3000, delaiJouissance: 5 }));
    expect(boite.dossier('BS-2026-001015')).toEqual({
      codeScpi: 'COME',
      montant: 3000,
      delaiJouissance: 5,
    });
  });

  it.each([[undefined], [-1], [2.5], ['5']])(
    'délai de jouissance absent ou invalide (%j) : null',
    (delaiJouissance) => {
      const boite = creerBoite();
      boite.ajouter(recu(0, { idMessage: 'a', montant: 3000, delaiJouissance }));
      expect(boite.dossier('BS-2026-001015')?.delaiJouissance).toBeNull();
    },
  );

  it('doublon et message incomplet ignorés ; dossier inconnu : null', () => {
    const boite = creerBoite();
    boite.ajouter(recu(0, { idMessage: 'a', montant: 3000 }));
    boite.ajouter(recu(1, { idMessage: 'a', montant: 9999 })); // doublon
    boite.ajouter(recu(2, { idMessage: 'c', montant: 'beaucoup' })); // incomplet
    expect(boite.dossier('BS-2026-001015')?.montant).toBe(3000);
    expect(boite.dossier('BS-2026-000404')).toBeNull();
  });

  it('mandats (US-18) : le plus récent par versement, doublons et incomplets ignorés', () => {
    const boite = creerBoite();
    const mandat = (idMessage: string, champs: Record<string, unknown> = {}) =>
      JSON.stringify({
        idMessage,
        idVersement: 'V-2002',
        codeSCPI: 'TREU',
        nomSCPI: 'Transitions Europe',
        nombreParts: 1,
        prixPart: 200,
        montant: 200,
        intervalleMois: 3,
        datePremierPrelevement: '2026-12-05',
        delaiJouissance: 5,
        iban: 'FR7630006000011234567890189',
        ...champs,
      });
    let offset = 0n;
    const ajouter = (valeur: string) =>
      boite.ajouter({ partition: 0, offset: offset++, cle: 'V-2002', valeur });
    ajouter(mandat('a', { nombreParts: 2, montant: 400 }));
    ajouter(mandat('b'));
    ajouter(mandat('b', { nombreParts: 9 })); // doublon (même idMessage)
    ajouter(mandat('c', { idVersement: 'V-2003', delaiJouissance: undefined }));
    ajouter(mandat('d', { idVersement: 'V-2004', intervalleMois: 0 })); // incomplet
    ajouter('pas du json');

    expect(boite.mandat('V-2002')).toEqual({
      idVersement: 'V-2002',
      codeScpi: 'TREU',
      nomScpi: 'Transitions Europe',
      nombreParts: 1,
      prixPart: 200,
      montant: 200,
      intervalleMois: 3,
      datePremierPrelevement: '2026-12-05',
      delaiJouissance: 5,
    });
    expect(boite.mandat('V-2003')).toMatchObject({ delaiJouissance: null });
    expect(boite.mandat('V-2004')).toBeNull();
    expect(boite.mandat('V-9999')).toBeNull();
    expect(boite.mandats().map((m) => m.idVersement)).toEqual(['V-2003', 'V-2002']);
  });

  it('détail d’un dossier (US-18, revenus) : parts, type, durée de démembrement', () => {
    const boite = creerBoite();
    let offset = 0n;
    const ajouter = (champs: Record<string, unknown>) =>
      boite.ajouter({
        partition: 0,
        offset: offset++,
        valeur: JSON.stringify({ idMessage: `m${offset}`, codeSCPI: 'COME', ...champs }),
      });
    ajouter({
      idDossier: 'BS-2026-000001',
      nomSCPI: 'Comète',
      nombreParts: 12,
      typeInvestissement: 'PLEINE_PROPRIETE',
    });
    ajouter({
      idDossier: 'BS-2026-000002',
      nombreParts: 4,
      typeInvestissement: 'USUFRUIT',
      dureeDemembrement: 5,
    });
    ajouter({ idDossier: 'BS-2026-000003', nombreParts: 4, typeInvestissement: 'AUTRE' });
    expect(boite.detail('BS-2026-000001')).toEqual({
      codeScpi: 'COME',
      nomScpi: 'Comète',
      nombreParts: 12,
      type: 'PLEINE_PROPRIETE',
      dureeDemembrement: null,
    });
    expect(boite.detail('BS-2026-000002')).toMatchObject({
      nomScpi: null, // message d'avant le 02/12/2026, sans nomSCPI
      type: 'USUFRUIT',
      dureeDemembrement: 5,
    });
    expect(boite.detail('BS-2026-000003')).toBeNull();
    expect(boite.detail('BS-2026-000009')).toBeNull();
  });
});
