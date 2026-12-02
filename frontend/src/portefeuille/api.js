import { apiBase } from '../api.js';
import { appelAuthentifie } from '../auth.js';

// Portefeuille (US-20, SCPI-267), backend/src/portefeuille/ :
//   listerInvestissements() -> { scpis: [...] } : dossiers de l'investisseur connecté,
//     regroupés par SCPI, triés par montant investi décroissant
export function listerInvestissements(base = apiBase()) {
  return appelAuthentifie(`${base}/portefeuille/investissements`);
}

// US-21 (SCPI-268) : versements programmés de l'investisseur connecté
//   listerVersementsProgrammes() -> { versements: [...] }, prochaine échéance d'abord
export function listerVersementsProgrammes(base = apiBase()) {
  return appelAuthentifie(`${base}/portefeuille/versements`);
}

// US-18 (SCPI-266) : revenus réellement versés par les SCPI à l'investisseur connecté
//   lireRevenusRecus() -> { revenus: [{ id, scpiNom, numeroDossier, periodeDebut, periodeFin,
//     nombreParts, montant, verseLe }], total }, du plus récent au plus ancien
export function lireRevenusRecus(base = apiBase()) {
  return appelAuthentifie(`${base}/portefeuille/revenus`);
}

// US-23 (SCPI-270) : part nette des revenus (après impôt sur le revenu et prélèvements
// sociaux), calculée par l'estimation fiscale (US-07, comme la simulation US-09) sur le
// revenu annuel de chaque SCPI : informations fiscales de l'investisseur, sinon taux par
// défaut. lignes : [{ scpiId, revenuAnnuel }] -> part nette (ex. 0,528), null si aucun revenu
export async function partNette(lignes, base = apiBase()) {
  if (lignes.length === 0) return null;
  const { revenus, net } = await appelAuthentifie(`${base}/estimation-fiscale`, {
    method: 'POST',
    corps: { lignes },
  });
  return revenus > 0 ? net / revenus : null;
}
