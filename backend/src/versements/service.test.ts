import { describe, expect, it, vi } from 'vitest';
import { ERREUR_SAISIE, KYC_NON_VALIDE, PRIX_INCONNU, PROFIL_REQUIS } from '../demandes/service.js';
import { HttpError } from '../logging/http-error.js';
import { VERSEMENT_NON_DISPONIBLE } from './regles.js';
import {
  creerVersementsService,
  numeroVersement,
  type DepotVersements,
  type ScpiVersement,
} from './service.js';

const MAINTENANT = new Date('2026-11-17T11:00:00Z');
const IBAN = 'FR7630006000011234567890189';

// Critères d'acceptation : Iroko Zen (202 €, déjà porteur) ; Transitions Europe (200 €,
// minimum 1 000 €) ; Comète (sans versement programmé)
const IROKO: ScpiVersement = {
  id: 1,
  nom: 'Iroko Zen',
  prixPart: 202,
  minimum: 202,
  versementProgramme: true,
  detientDesParts: true,
};
const TRANSITIONS: ScpiVersement = {
  id: 2,
  nom: 'Transitions Europe',
  prixPart: 200,
  minimum: 1000,
  versementProgramme: true,
  detientDesParts: false,
};
const COMETE: ScpiVersement = { ...TRANSITIONS, id: 3, nom: 'Comète', versementProgramme: false };

const SAISIE = {
  scpiId: 1,
  parcours: 'deja_porteur',
  nombreParts: 1,
  intervalleMois: 3,
  datePremierPrelevement: '2026-12-05',
  iban: IBAN,
  mandatAccepte: true,
};

function preparer(kyc = true, scpis = [IROKO, TRANSITIONS, COMETE], profil = true) {
  const depot = {
    kycComplet: vi.fn().mockResolvedValue(kyc),
    profilValide: vi.fn().mockResolvedValue(profil),
    scpis: vi.fn().mockResolvedValue(scpis),
    scpi: vi.fn(async (_u: string, id: number) => scpis.find((s) => s.id === id) ?? null),
    creer: vi.fn(async (_v, initial) => ({
      id: 2002,
      dossierInitial: initial ? { id: 1050, demandeLe: MAINTENANT } : null,
    })),
  } satisfies DepotVersements;
  return { depot, service: creerVersementsService(depot, () => MAINTENANT) };
}

async function erreur(promesse: Promise<unknown>) {
  try {
    await promesse;
  } catch (err) {
    return err as HttpError;
  }
  throw new Error('erreur attendue');
}

describe('contexte de l’écran (US-17)', () => {
  it('SCPI avec détention, et date de premier prélèvement au plus tôt', async () => {
    const { service, depot } = preparer();
    expect(await service.contexte('u1')).toEqual({
      scpis: [IROKO, TRANSITIONS, COMETE],
      datePremierPrelevementMin: '2026-11-24',
    });
    expect(depot.scpis).toHaveBeenCalledWith('u1');
  });

  it('KYC non validé : 403', async () => {
    const { service } = preparer(false);
    expect(await erreur(service.contexte('u1'))).toMatchObject({
      status: 403,
      message: KYC_NON_VALIDE,
    });
  });
});

describe('programmer un versement (US-17)', () => {
  it('scénario « déjà porteur de parts » : 202 € par échéance, 3 échéances', async () => {
    const { service, depot } = preparer();
    const versement = await service.creer('u1', SAISIE);
    expect(depot.creer).toHaveBeenCalledWith(
      {
        utilisateurId: 'u1',
        scpiId: 1,
        scpiNom: 'Iroko Zen',
        parcours: 'deja_porteur',
        nombreParts: 1,
        prixPart: 202,
        montant: 202,
        intervalleMois: 3,
        premierPrelevementLe: '2026-12-05',
        iban: IBAN,
      },
      null,
    );
    expect(versement).toEqual({
      id: 2002,
      numero: 'V-2002',
      scpiId: 1,
      scpiNom: 'Iroko Zen',
      parcours: 'deja_porteur',
      nombreParts: 1,
      prixPart: 202,
      montant: 202,
      intervalleMois: 3,
      datePremierPrelevement: '2026-12-05',
      statut: 'actif',
      echeances: ['2026-12-05', '2027-03-05', '2027-06-05'],
      nombreSur12Mois: 4,
      totalSur12Mois: 808,
      dossierInitial: null,
    });
  });

  it('déjà porteur : des parts initiales envoyées sont ignorées', async () => {
    const { service, depot } = preparer();
    await service.creer('u1', { ...SAISIE, partsInitiales: 5 });
    expect(depot.creer).toHaveBeenCalledWith(expect.anything(), null);
  });

  it('scénario « première souscription » : dossier de 5 parts et 1 000 €, 200 € par mois', async () => {
    const { service, depot } = preparer();
    const versement = await service.creer('u1', {
      ...SAISIE,
      scpiId: 2,
      parcours: 'premiere_souscription',
      partsInitiales: 5,
      intervalleMois: 1,
    });
    expect(depot.creer).toHaveBeenCalledWith(
      expect.objectContaining({ parcours: 'premiere_souscription', montant: 200 }),
      { nombreParts: 5, montant: 1000 },
    );
    expect(versement).toMatchObject({
      montant: 200,
      intervalleMois: 1,
      statut: 'actif',
      totalSur12Mois: 2400,
      dossierInitial: { id: 1050, numero: 'BS-2026-001050', nombreParts: 5, montant: 1000 },
    });
  });

  it('scénario « investissement initial sous le minimum » : 400 avec le message US-11', async () => {
    const { service, depot } = preparer();
    const message = 'Le minimum à investir pour cette SCPI est de 1 000 €, soit 5 parts.';
    const err = await erreur(
      service.creer('u1', {
        ...SAISIE,
        scpiId: 2,
        parcours: 'premiere_souscription',
        partsInitiales: 4,
      }),
    );
    // messageMinimum (US-11) écrit les montants avec des espaces insécables
    const texte = (valeur: unknown) => String(valeur).replace(/\s/g, ' ');
    expect(err.status).toBe(400);
    expect(texte(err.message)).toBe(message);
    expect(texte((err.details.erreurs as Record<string, string>).partsInitiales)).toBe(message);
    expect(depot.creer).not.toHaveBeenCalled();
  });

  it('scénario « SCPI sans versement programmé » : 400', async () => {
    const { service } = preparer();
    expect(await erreur(service.creer('u1', { ...SAISIE, scpiId: 3 }))).toMatchObject({
      status: 400,
      message: VERSEMENT_NON_DISPONIBLE,
    });
  });

  it('saisie invalide : 400 avec un message par champ', async () => {
    const { service } = preparer();
    expect(await erreur(service.creer('u1', { ...SAISIE, intervalleMois: 13 }))).toMatchObject({
      status: 400,
      message: ERREUR_SAISIE,
      details: { erreurs: { intervalleMois: 'Choisissez un intervalle entre 1 et 12 mois.' } },
    });
  });

  it('SCPI absente : 404 ; prix inconnu : 422 ; KYC non validé : 403', async () => {
    const { service } = preparer(true, [{ ...IROKO, prixPart: null }]);
    expect(await erreur(service.creer('u1', { ...SAISIE, scpiId: 9 }))).toMatchObject({
      status: 404,
    });
    expect(await erreur(service.creer('u1', SAISIE))).toMatchObject({
      status: 422,
      message: PRIX_INCONNU,
    });
    expect(await erreur(preparer(false).service.creer('u1', SAISIE))).toMatchObject({
      status: 403,
      message: PROFIL_REQUIS,
    });
  });

  it('AN-01 : profil investisseur non validé : 403 « Profil investisseur requis », rien n’est créé', async () => {
    const { service, depot } = preparer(true, undefined, false);
    expect(await erreur(service.creer('u1', SAISIE))).toMatchObject({
      status: 403,
      message: PROFIL_REQUIS,
    });
    expect(depot.profilValide).toHaveBeenCalledWith('u1');
    expect(depot.scpi).not.toHaveBeenCalled();
    expect(depot.creer).not.toHaveBeenCalled();
  });

  it('numéro du versement : V-<id>', () => {
    expect(numeroVersement(2002)).toBe('V-2002');
  });
});
