// Complétude du dossier KYC (AN-26) : après une modification lancée depuis le
// récapitulatif, on ne revient au récapitulatif que si toutes les étapes sont complètes.
// Une modification peut en effet rendre une autre étape incomplète (ex. une nationalité
// hors Union européenne demande un titre de séjour à l'étape « Pièces justificatives »).
import { ETAPES, erreursEtape } from './etapes.js';
import { piecesManquantes } from './pieces.js';

// Erreurs d'une étape, par nom de champ (ou par type de pièce pour l'étape des pièces)
export function erreursDe(etape, reponses, pieces, aujourdhui) {
  return etape.id === 'pieces'
    ? piecesManquantes(reponses, pieces)
    : erreursEtape(etape, reponses, aujourdhui);
}

// Index de la première étape incomplète, ou -1 si le dossier est complet
export function premiereEtapeIncomplete(reponses, pieces, aujourdhui) {
  return ETAPES.findIndex(
    (etape) => Object.keys(erreursDe(etape, reponses, pieces, aujourdhui)).length > 0,
  );
}
