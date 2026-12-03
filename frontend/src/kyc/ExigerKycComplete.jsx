// Garde unique des écrans de l'application (US-04b scénario 2, AN-01) : le KYC puis le
// profil investisseur sont bloquants.
//   pas de session              -> page de connexion (session expirée : le routeur s'en charge)
//   KYC non validé              -> formulaire KYC (/connaissance-client)
//   profil investisseur absent  -> formulaire investisseur (/formulaire-investisseur)
//   KYC et profil validés       -> l'écran demandé
//   exigerProfil={false}        -> KYC seul exigé (le formulaire investisseur lui-même)
//   raccourci de test du poste (outils/passerFormulaires.js) : KYC et profil non exigés
// Tout nouvel écran réservé aux utilisateurs est déclaré dans Routeur.jsx à l'intérieur de
// <ExigerKycComplete> ; seules la déconnexion et les pages légales y échappent.
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { sessionExpiree as sessionExpireeParDefaut, utilisateurConnecte } from '../auth.js';
import { lireQuestionnaire } from '../investisseur/api.js';
import { formulairesPassables } from '../outils/passerFormulaires.js';
import { lireKyc } from './api.js';

function naviguer(url) {
  window.location.assign(url);
}

export default function ExigerKycComplete({
  children,
  exigerProfil = true,
  lireUtilisateur = utilisateurConnecte,
  lire = lireKyc,
  lireProfil = lireQuestionnaire,
  allerA = naviguer,
  passer = formulairesPassables(),
  sessionExpiree = sessionExpireeParDefaut,
}) {
  const { data: utilisateur, isError: erreurSession } = useQuery({
    queryKey: ['utilisateur-connecte'],
    queryFn: () => lireUtilisateur(),
    retry: false,
  });
  const { data: kyc, isError: erreurKyc } = useQuery({
    queryKey: ['kyc'],
    queryFn: () => lire(),
    enabled: Boolean(utilisateur) && !passer,
    retry: false,
  });
  const kycValide = kyc?.statut === 'complete';
  // Avancement du formulaire investisseur : { valide } = profil validé (US-05b)
  const { data: avancement, isError: erreurProfil } = useQuery({
    queryKey: ['formulaire-investisseur'],
    queryFn: () => lireProfil(),
    enabled: exigerProfil && kycValide && !passer,
    retry: false,
  });

  useEffect(() => {
    // Session expirée : le routeur ouvre déjà l'écran de connexion ; un rechargement de
    // la page ici effacerait le message « session expirée »
    if (utilisateur === null) {
      if (!sessionExpiree()) allerA('/connexion');
    } else if (kyc && !kycValide) allerA('/connaissance-client');
    // exigerProfil : l'avancement peut rester en cache après un autre écran ; sur le
    // formulaire investisseur lui-même, pas de redirection (boucle)
    else if (exigerProfil && avancement && !avancement.valide) allerA('/formulaire-investisseur');
  }, [utilisateur, kyc, kycValide, exigerProfil, avancement, allerA, sessionExpiree]);

  if (erreurSession || erreurKyc || (exigerProfil && erreurProfil)) {
    return (
      <p className="compte__alerte" role="alert">
        Le service est momentanément indisponible, réessayez dans quelques instants.
      </p>
    );
  }
  if (passer) return utilisateur ? children : null;
  if (!kycValide) return null;
  if (!exigerProfil) return children;
  return avancement?.valide ? children : null;
}
