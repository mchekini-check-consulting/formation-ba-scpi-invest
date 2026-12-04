// AN-43 : écrans publics d'entrée (accueil, inscription, connexion) quand une session est
// ouverte. L'utilisateur connecté n'y reste pas : il est envoyé là où la garde des écrans
// connectés (kyc/ExigerKycComplete.jsx) l'enverrait lui-même :
//   pas de session (ou session expirée)  -> l'écran demandé
//   KYC non validé                       -> formulaire KYC (/connaissance-client)
//   profil investisseur non validé       -> formulaire investisseur (/formulaire-investisseur)
//   KYC et profil validés                -> Catalogue
//   service indisponible                 -> l'écran demandé (rien de bloquant)
// Mêmes lectures (et même cache) que la garde ; session lue une fois à l'ouverture de
// l'écran : après la connexion ou l'inscription, l'écran poursuit lui-même son parcours.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { jeton, utilisateurConnecte } from '../auth.js';
import { lireQuestionnaire } from '../investisseur/api.js';
import { lireKyc } from '../kyc/api.js';
import { formulairesPassables } from '../outils/passerFormulaires.js';
import { ESPACE } from '../MiseEnPage.jsx';

export default function RedirigerSiConnecte({
  children,
  lireUtilisateur = utilisateurConnecte,
  lire = lireKyc,
  lireProfil = lireQuestionnaire,
  passer = formulairesPassables(),
}) {
  const [session] = useState(() => Boolean(jeton()));
  const { data: utilisateur, isError: erreurSession } = useQuery({
    queryKey: ['utilisateur-connecte'],
    queryFn: () => lireUtilisateur(),
    enabled: session,
    retry: false,
  });
  const { data: kyc, isError: erreurKyc } = useQuery({
    queryKey: ['kyc'],
    queryFn: () => lire(),
    enabled: Boolean(utilisateur) && !passer,
    retry: false,
  });
  const kycValide = kyc?.statut === 'complete';
  const { data: avancement, isError: erreurProfil } = useQuery({
    queryKey: ['formulaire-investisseur'],
    queryFn: () => lireProfil(),
    enabled: kycValide && !passer,
    retry: false,
  });

  if (!session || utilisateur === null || erreurSession || erreurKyc || erreurProfil) {
    return children;
  }
  if (!utilisateur) return null; // session en cours de vérification
  const vers = destination({ passer, kyc, kycValide, avancement });
  return vers ? <Navigate to={vers} replace /> : null;
}

// Écran où envoyer l'utilisateur connecté ; undefined tant que les lectures sont en cours
function destination({ passer, kyc, kycValide, avancement }) {
  if (passer) return ESPACE;
  if (!kyc) return undefined;
  if (!kycValide) return '/connaissance-client';
  if (!avancement) return undefined;
  return avancement.valide ? ESPACE : '/formulaire-investisseur';
}
