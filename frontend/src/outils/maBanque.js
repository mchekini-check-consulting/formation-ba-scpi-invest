// Appels de l'écran « Ma banque » (dev uniquement) au backend banque-investisseur, la
// banque simulée de l'investisseur (US-15) :
//   GET  /virements -> { virements: [{ idMessage, ibanBeneficiaire, bicBeneficiaire,
//                        montant, libelle, dateExecution, emisLe }] } (plus récent d'abord)
//   POST /virements { ibanBeneficiaire, bicBeneficiaire, montant, libelle }
//        -> 201 { virement } ; 400 / 503 { message } à afficher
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
