import {
  ERREUR_SAISIE,
  exigerProfilInvestisseur,
  KYC_NON_VALIDE,
  messageMinimum,
  numeroDossier,
  PRIX_INCONNU,
} from '../demandes/service.js';
import { HttpError } from '../logging/http-error.js';
import { loggable } from '../logging/service.js';
import {
  datePremierPrelevementMin,
  echeancier,
  type Parcours,
  VERSEMENT_NON_DISPONIBLE,
  verifier,
} from './regles.js';

// US-17 « Programmer un versement » (SCPI-265), écran /versements/nouveau, réservé à
// l'investisseur connecté au KYC validé (comme « Investir » ; le KYC validé garantit la
// résidence fiscale en France, C5) ; la création exige en plus le profil investisseur
// validé (AN-01) :
//   - contexte : SCPI du catalogue (prix de part, minimum, versement programmé proposé ou
//     non) et, pour chacune, si l'investisseur y a déjà un investissement actif (règle 3 :
//     parcours présélectionné) ; date du premier prélèvement au plus tôt (règle 9) ;
//   - creer : contrôles (regles.ts), puis, dans une transaction, le dossier de
//     l'investissement initial (première souscription : « Demande envoyée », pleine
//     propriété, parcours ponctuel E9) et le versement au statut « Actif ». Le mandat part
//     ensuite à la SCPI (transmission.ts).
// IBAN : jamais dans les logs (loggable ne journalise ni les arguments ni le retour).

export type ScpiVersement = {
  id: number;
  nom: string;
  prixPart: number | null;
  minimum: number | null;
  versementProgramme: boolean;
  detientDesParts: boolean; // investissement actif de l'investisseur sur cette SCPI
};

export type NouveauVersement = {
  utilisateurId: string;
  scpiId: number;
  scpiNom: string;
  parcours: Parcours;
  nombreParts: number;
  prixPart: number;
  montant: number;
  intervalleMois: number;
  premierPrelevementLe: string;
  iban: string;
};

export type InvestissementInitial = { nombreParts: number; montant: number };

export type DepotVersements = {
  kycComplet(utilisateurId: string): Promise<boolean>;
  // true si le profil investisseur est validé (AN-01)
  profilValide(utilisateurId: string): Promise<boolean>;
  // SCPI du catalogue, par nom, avec la détention de l'investisseur
  scpis(utilisateurId: string): Promise<ScpiVersement[]>;
  // Une SCPI du catalogue ; null si elle n'existe pas (ou plus)
  scpi(utilisateurId: string, scpiId: number): Promise<ScpiVersement | null>;
  // Dans une transaction : dossier initial (s'il y en a un) puis versement
  creer(
    versement: NouveauVersement,
    initial: InvestissementInitial | null,
  ): Promise<{ id: number; dossierInitial: { id: number; demandeLe: Date } | null }>;
};

export type Contexte = { scpis: ScpiVersement[]; datePremierPrelevementMin: string };

export type VersementCree = {
  id: number;
  numero: string;
  scpiId: number;
  scpiNom: string;
  parcours: Parcours;
  nombreParts: number;
  prixPart: number;
  montant: number;
  intervalleMois: number;
  datePremierPrelevement: string;
  statut: 'actif';
  echeances: string[];
  nombreSur12Mois: number;
  totalSur12Mois: number;
  // Première souscription : dossier de l'investissement initial (lien vers son suivi)
  dossierInitial: { id: number; numero: string; nombreParts: number; montant: number } | null;
};

// Numéro du versement vu par l'investisseur et envoyé à la SCPI : « V-<numéro> »
export const numeroVersement = (id: number) => `V-${id}`;

const arrondi = (montant: number) => Math.round(montant * 100) / 100;

export function creerVersementsService(
  depot: DepotVersements,
  maintenant: () => Date = () => new Date(),
) {
  async function exigerKyc(utilisateurId: string) {
    if (!(await depot.kycComplet(utilisateurId))) throw new HttpError(403, KYC_NON_VALIDE);
  }

  async function contexte(utilisateurId: string): Promise<Contexte> {
    await exigerKyc(utilisateurId);
    return {
      scpis: await depot.scpis(utilisateurId),
      datePremierPrelevementMin: datePremierPrelevementMin(maintenant()),
    };
  }

  // 400 { message, erreurs } : saisie invalide, SCPI sans versement programmé, minimum de
  // l'investissement initial non atteint ; 403 « Profil investisseur requis » si le KYC ou
  // le profil investisseur n'est pas validé (AN-01) ; 404 SCPI absente ; 422 prix de part
  // inconnu
  async function creer(
    utilisateurId: string,
    brut: Record<string, unknown>,
  ): Promise<VersementCree> {
    await exigerProfilInvestisseur(depot, utilisateurId);
    const resultat = verifier(brut, maintenant());
    if ('erreurs' in resultat) {
      throw new HttpError(400, ERREUR_SAISIE, { erreurs: resultat.erreurs });
    }
    const saisie = resultat.saisie;
    const scpi = await depot.scpi(utilisateurId, saisie.scpiId);
    if (!scpi) throw new HttpError(404, VERSEMENT_NON_DISPONIBLE);
    if (!scpi.versementProgramme) {
      throw new HttpError(400, VERSEMENT_NON_DISPONIBLE, {
        erreurs: { scpiId: VERSEMENT_NON_DISPONIBLE },
      });
    }
    const prixPart = scpi.prixPart;
    if (prixPart === null || prixPart <= 0) throw new HttpError(422, PRIX_INCONNU);

    // Règle 4 : investissement initial, mêmes règles que US-11 (minimum de la SCPI)
    let initial: InvestissementInitial | null = null;
    if (saisie.parcours === 'premiere_souscription' && saisie.partsInitiales !== null) {
      const montantInitial = arrondi(saisie.partsInitiales * prixPart);
      if (scpi.minimum !== null && montantInitial < scpi.minimum) {
        const message = messageMinimum(scpi.minimum, prixPart);
        throw new HttpError(400, message, { erreurs: { partsInitiales: message } });
      }
      initial = { nombreParts: saisie.partsInitiales, montant: montantInitial };
    }

    const montant = arrondi(saisie.nombreParts * prixPart);
    const nouveau: NouveauVersement = {
      utilisateurId,
      scpiId: scpi.id,
      scpiNom: scpi.nom,
      parcours: saisie.parcours,
      nombreParts: saisie.nombreParts,
      prixPart,
      montant,
      intervalleMois: saisie.intervalleMois,
      premierPrelevementLe: saisie.datePremierPrelevement,
      iban: saisie.iban,
    };
    const { id, dossierInitial } = await depot.creer(nouveau, initial);
    return {
      id,
      numero: numeroVersement(id),
      scpiId: scpi.id,
      scpiNom: scpi.nom,
      parcours: saisie.parcours,
      nombreParts: saisie.nombreParts,
      prixPart,
      montant,
      intervalleMois: saisie.intervalleMois,
      datePremierPrelevement: saisie.datePremierPrelevement,
      statut: 'actif',
      ...echeancier(saisie.datePremierPrelevement, saisie.intervalleMois, montant),
      dossierInitial:
        dossierInitial && initial
          ? {
              id: dossierInitial.id,
              numero: numeroDossier(dossierInitial.id, dossierInitial.demandeLe),
              ...initial,
            }
          : null,
    };
  }

  return loggable('VersementsService', { contexte, creer });
}

export type VersementsService = ReturnType<typeof creerVersementsService>;
