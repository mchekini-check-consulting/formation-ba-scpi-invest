// Libellés de l'écran « Mon portefeuille » (US-20, SCPI-267). Les calculs (regroupement,
// tri, montants, revenus) sont faits par le backend (backend/src/portefeuille/service.ts).
import { formaterDate } from '../investir/demande.js';

// Mode dans le tableau des dossiers (maquette validée par le BA)
const MODES_COURTS = {
  ponctuel: 'Ponctuelle',
  programme: 'Programmé',
};

export const libelleModeCourt = (id) => MODES_COURTS[id] ?? id;

// Statut dans le tableau des dossiers : libellé complet C2 (libelleStatut de
// investir/demande.js). AN-50 : plus de badge court « Actif », le dossier actif affiche
// « Paiement reçu, investissement actif », comme le dossier accepté son libellé complet.

// US-19 règle 2 (SCPI-272) : texte de la story
export const AUCUN_INVESTISSEMENT = 'Vous n’avez encore rien investi.';

// Pastilles du bandeau : « 1 SCPI », « 3 SCPI » (invariable) ; « 1 dossier », « 6 dossiers »
export const nombreScpis = (n) => `${n} SCPI`;
export const nombreDossiers = (n) => `${n} dossier${n > 1 ? 's' : ''}`;

// Règle 3 : selon le statut, date d'entrée en jouissance, référence de virement ou motif
// de refus (null si le dossier n'en a pas)
export function detailDossier(dossier) {
  if (dossier.statut === 'investissement_actif' && dossier.jouissanceLe) {
    return `Jouissance le ${formaterDate(dossier.jouissanceLe)}`;
  }
  if (dossier.statut === 'acceptee_attente_paiement' && dossier.referenceVirement) {
    return `Réf. virement : ${dossier.referenceVirement}`;
  }
  if (dossier.statut === 'refusee' && dossier.motifRefus) {
    return `Motif : ${dossier.motifRefus}`;
  }
  return null;
}
