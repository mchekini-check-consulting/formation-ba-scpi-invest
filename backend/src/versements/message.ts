import type { ReponsesKyc } from '../db/schema.js';
import { numeroDossier } from '../demandes/service.js';
import { bloc, BLOCS_KYC } from '../transmission/message.js';
import type { Parcours } from './regles.js';
import { numeroVersement } from './service.js';

// US-17 (SCPI-265), règle 13 : mandat de prélèvement publié sur
// scpi.versement-programme.mandat.v1, pour que la SCPI partenaire effectue les prélèvements.
// Format proposé par l'équipe (absent de C3, validé par le BA le 01/12/2026), sur le modèle
// du message du dossier (US-12). US-18 (validé le 02/12/2026) : + delaiJouissance (mois,
// catalogue ; null si non communiqué), pour que la SCPI calcule la date d'entrée en
// jouissance de chaque prélèvement ; + nomSCPI (nom de la SCPI, pour les écrans de test). Contient l'IBAN et des données personnelles : jamais dans
// les logs.

export type VersementATransmettre = {
  id: number;
  idMessage: string; // fixé à la création : identique à chaque tentative (doublon C3)
  codeScpi: string;
  scpiNom: string; // US-18 : nom de la SCPI, pour les écrans de test
  delaiJouissance: number | null;
  parcours: Parcours;
  dossierInitial: { id: number; demandeLe: Date } | null;
  nombreParts: number;
  prixPart: number;
  montant: number;
  intervalleMois: number;
  premierPrelevementLe: string;
  iban: string;
  mandatAccepteLe: Date;
  email: string;
  reponsesKyc: ReponsesKyc;
};

const PARCOURS_C3: Record<Parcours, string> = {
  premiere_souscription: 'PREMIERE_SOUSCRIPTION',
  deja_porteur: 'DEJA_PORTEUR',
};

export function construireMessageMandat(versement: VersementATransmettre) {
  const kyc = versement.reponsesKyc;
  return {
    idMessage: versement.idMessage,
    idVersement: numeroVersement(versement.id),
    codeSCPI: versement.codeScpi,
    nomSCPI: versement.scpiNom,
    delaiJouissance: versement.delaiJouissance,
    parcours: PARCOURS_C3[versement.parcours],
    // Première souscription : dossier de l'investissement initial (scpi.souscription.dossier.v1)
    idDossierInitial: versement.dossierInitial
      ? numeroDossier(versement.dossierInitial.id, versement.dossierInitial.demandeLe)
      : null,
    nombreParts: versement.nombreParts,
    prixPart: versement.prixPart,
    montant: versement.montant,
    typeInvestissement: 'PLEINE_PROPRIETE',
    modeInvestissement: 'VERSEMENT_PROGRAMME',
    intervalleMois: versement.intervalleMois,
    datePremierPrelevement: versement.premierPrelevementLe,
    iban: versement.iban,
    dateMandat: versement.mandatAccepteLe.toISOString(),
    investisseur: {
      email: versement.email,
      identite: bloc(kyc, BLOCS_KYC.identite),
      coordonnees: bloc(kyc, BLOCS_KYC.coordonnees),
    },
  };
}

export type MessageMandat = ReturnType<typeof construireMessageMandat>;
