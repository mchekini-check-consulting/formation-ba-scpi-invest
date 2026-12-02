// Appels de l'écran « Ma banque » (dev uniquement) au backend banque-investisseur, la
// banque simulée de l'investisseur (US-15) :
//   GET  /virements -> { virements: [{ idMessage, ibanBeneficiaire, bicBeneficiaire,
//                        montant, libelle, dateExecution, emisLe }] } (plus récent d'abord)
//   POST /virements { ibanBeneficiaire, bicBeneficiaire, montant, libelle }
//        -> 201 { virement } ; 400 / 503 { message } à afficher
//   GET  /mouvements (US-18) -> { mouvements: [{ idMessage, sens DEBIT | CREDIT,
//                        nature PRELEVEMENT | REVENUS, statut EFFECTUE | REJETE, emetteur,
//                        montant, date, libelle, motif, recuLe }] } (plus récent d'abord) :
//        prélèvements et revenus publiés par la SCPI simulée
// Ouvert sans connexion ; ailleurs qu'en dev, le backend répond 404.
import { apiBase } from '../api.js';

export const BACKEND = 'banque-investisseur';

export async function lireVirements(base = apiBase(location.hostname, BACKEND)) {
  const reponse = await fetch(`${base}/virements`);
  if (!reponse.ok) throw new Error(`La banque ne répond pas (${reponse.status}).`);
  return (await reponse.json()).virements;
}

export async function emettreVirement(saisie, base = apiBase(location.hostname, BACKEND)) {
  const reponse = await fetch(`${base}/virements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(saisie),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw new Error(corps.message ?? `La banque ne répond pas (${reponse.status}).`);
  return corps.virement;
}

export async function lireMouvements(base = apiBase(location.hostname, BACKEND)) {
  const reponse = await fetch(`${base}/mouvements`);
  if (!reponse.ok) throw new Error(`La banque ne répond pas (${reponse.status}).`);
  return (await reponse.json()).mouvements;
}

// US-18 : montant signé d'un mouvement : « −200,00 € » au débit, « +37,50 € » au crédit
export function montantSigne({ sens, montant }) {
  const valeur = montant.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
  });
  return `${sens === 'DEBIT' ? '−' : '+'}${valeur}`;
}

// US-18 : prélèvement rejeté par la SCPI : affiché, mais sans effet sur le compte
export const estRejete = (mouvement) => mouvement.statut === 'REJETE';

// « 2026-12-05 » -> « 05/12/2026 »
export const jourCivil = (aaaammjj) => (aaaammjj ? aaaammjj.split('-').reverse().join('/') : '—');
