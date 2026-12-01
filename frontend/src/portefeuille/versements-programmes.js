// Textes du bloc « Mes versements programmés » du portefeuille (US-21, SCPI-268).
// Critère d'acceptation : « Iroko Zen · 1 part, 202 € tous les 3 mois · prochaine échéance
// 05/12/2026 · cumul versé 404 € · Actif ».
import { formaterDate } from '../investir/demande.js';
import { formaterEuros } from '../utils/format.js';
import { libelleIntervalle } from '../versements/versement.js';

export const ERREUR_VERSEMENTS =
  'Vos versements programmés ne peuvent pas être affichés pour le moment. Réessayez dans quelques instants.';

const STATUTS = { actif: 'Actif' };

// « 1 part », « 3 parts »
const parts = (nombre) => `${nombre} ${nombre > 1 ? 'parts' : 'part'}`;

// « 1 part, 202 € tous les 3 mois »
export const echeance = (versement) =>
  `${parts(versement.nombreParts)}, ${formaterEuros(versement.montant)} ${libelleIntervalle(
    versement.intervalleMois,
  )}`;

export const libelleStatutVersement = (statut) => STATUTS[statut] ?? statut;

// « Dernier prélèvement rejeté le 05/09/2026 : Provision insuffisante » ; null sans rejet
export const texteRejet = ({ dernierRejet }) =>
  dernierRejet
    ? `Dernier prélèvement rejeté le ${formaterDate(dernierRejet.le)} : ${dernierRejet.motif}`
    : null;
