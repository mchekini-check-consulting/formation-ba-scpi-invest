// Choix de l'écran selon l'adresse de la page, avec React Router (nginx renvoie
// index.html pour toute adresse : nginx.conf). Le routeur (BrowserRouter) est posé
// dans main.jsx ; les tests utilisent MemoryRouter.
import { Suspense, useEffect, ViewTransition } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router';
import App from './App.jsx';
import { EVENEMENT_SESSION_EXPIREE } from './auth.js';
import Catalogue from './catalogue/Catalogue.jsx';
import Comparateur from './comparaison/Comparateur.jsx';
import Connexion from './connexion/Connexion.jsx';
import Fiche from './fiche/Fiche.jsx';
import InformationsFiscales from './fiscalite/InformationsFiscales.jsx';
import Investir from './investir/Investir.jsx';
import SuiviDemande from './investir/SuiviDemande.jsx';
import { memoriserPage } from './connexion/destination.js';
import Indicateurs from './Indicateurs.jsx';
import FormulaireInvestisseur from './investisseur/FormulaireInvestisseur.jsx';
import MiseAJourProfil from './investisseur/MiseAJourProfil.jsx';
import Inscription from './inscription/Inscription.jsx';
import ExigerKycComplete from './kyc/ExigerKycComplete.jsx';
import Kyc from './kyc/Kyc.jsx';
import Cgu from './legal/Cgu.jsx';
import Confidentialite from './legal/Confidentialite.jsx';
import Contact from './legal/Contact.jsx';
import MentionsLegales from './legal/MentionsLegales.jsx';
import PageBientot from './navigation/PageBientot.jsx';
import { CHEMIN_MISE_A_JOUR } from './navigation/rappel.js';
import RedirigerSiConnecte from './navigation/RedirigerSiConnecte.jsx';
import { classeEntree } from './navigation/transitions.js';
import BoiteScpi from './outils/BoiteScpi.jsx';
import {
  CHEMIN_BOITE_SCPI,
  CHEMIN_IMPORT_CATALOGUE,
  CHEMIN_MA_BANQUE,
} from './outils/environnement.js';
import MaBanque from './outils/MaBanque.jsx';
import { formulairesPassables } from './outils/passerFormulaires.js';
import ImportCatalogue from './outils/ImportCatalogue.jsx';
import Portefeuille from './portefeuille/Portefeuille.jsx';
import Profil from './profil/Profil.jsx';
import Simulation from './simulation/Simulation.jsx';
import MesSimulations from './mes-simulations/MesSimulations.jsx';
import ProgrammerVersement from './versements/ProgrammerVersement.jsx';

// Adresses définitives des écrans du sprint 2 (convention C1), en attente de leur US ;
// actif : entrée du menu marquée sélectionnée. US-17 : /versements/nouveau est développé.
const ECRANS_A_VENIR = [];

// Email pré-rempli transmis par l'adresse (?email=...)
function useEmailDeLAdresse() {
  const [parametres] = useSearchParams();
  return parametres.get('email') ?? '';
}

// Bouton cliqué pour arriver sur la page (LienCompte, MiseEnPage.jsx) : son texte
// glisse jusqu'au titre du formulaire
function useOrigine() {
  return useLocation().state?.origine;
}

function PageInscription() {
  return <Inscription emailInitial={useEmailDeLAdresse()} origine={useOrigine()} />;
}

function PageConnexion() {
  return <Connexion emailInitial={useEmailDeLAdresse()} origine={useOrigine()} />;
}

// passer : raccourci de test du poste (outils/passerFormulaires.js) : KYC et formulaire
// investisseur sautés, leurs adresses mènent au Catalogue (connexion toujours exigée)
// garde : réglages transmis à la garde des écrans connectés (tests : lectures simulées)
export default function Routeur({ passer = formulairesPassables(), garde = {} }) {
  // AN-01 : garde unique des écrans connectés (kyc/ExigerKycComplete.jsx) : KYC puis
  // profil investisseur validés, sauf exigerProfil: false (formulaire investisseur)
  const proteger = (ecran, { exigerProfil = true } = {}) => (
    <ExigerKycComplete passer={passer} {...garde} exigerProfil={exigerProfil}>
      {ecran}
    </ExigerKycComplete>
  );
  // AN-43 : accueil, inscription et connexion avec une session ouverte -> Catalogue (ou
  // l'étape du parcours d'entrée à terminer), mêmes lectures que la garde
  const entreePublique = (ecran) => (
    <RedirigerSiConnecte passer={passer} {...garde}>
      {ecran}
    </RedirigerSiConnecte>
  );
  // Changement d'écran animé (<ViewTransition>, réglages dans index.css) : l'écran
  // quitté s'efface, le nouveau apparaît (sauf les écrans connectés, affichés directement :
  // navigation/transitions.js) ;
  // un écran par adresse (key)
  const { pathname } = useLocation();
  // Dernier écran du parcours, pour y revenir après une reconnexion (destination.js)
  useEffect(() => {
    memoriserPage(pathname.replace(/\/+$/, '') || '/');
  }, [pathname]);
  // US-03b : session expirée pendant un appel au backend (auth.js) -> écran de connexion,
  // qui affiche « Votre session a expiré »
  const naviguer = useNavigate();
  useEffect(() => {
    const versConnexion = () => naviguer('/connexion', { replace: true });
    window.addEventListener(EVENEMENT_SESSION_EXPIREE, versConnexion);
    return () => window.removeEventListener(EVENEMENT_SESSION_EXPIREE, versConnexion);
  }, [naviguer]);
  return (
    // Suspense hors de la transition : un écran qui attend ses données (Fiche) laisse
    // l'écran précédent affiché jusqu'à ce qu'il soit prêt (navigation dans startTransition)
    <Suspense fallback={null}>
      <ViewTransition
        key={pathname}
        enter={classeEntree(pathname)}
        exit="ecran-sort"
        default="none"
      >
        <Routes>
          <Route path="/inscription" element={entreePublique(<PageInscription />)} />
          <Route path="/connexion" element={entreePublique(<PageConnexion />)} />
          <Route
            path="/connaissance-client"
            element={passer ? <Navigate to="/catalogue" replace /> : <Kyc />}
          />
          {/* Ancienne adresse du KYC (favoris, liens déjà envoyés) */}
          <Route path="/kyc" element={<Navigate to="/connaissance-client" replace />} />
          {/* Écrans de l'application (AN-01) : session, KYC puis profil investisseur validés
            exigés par une garde unique (proteger) ; le formulaire investisseur n'exige que le
            KYC (sinon boucle) */}
          <Route
            path="/formulaire-investisseur"
            element={
              passer ? (
                <Navigate to="/catalogue" replace />
              ) : (
                proteger(<FormulaireInvestisseur />, { exigerProfil: false })
              )
            }
          />
          <Route path="/catalogue" element={proteger(<Catalogue />)} />
          {/* Fiche d'une SCPI (US-02), ouverte par « En savoir plus » du Catalogue */}
          <Route path="/catalogue/:id" element={proteger(<Fiche />)} />
          {/* Demande d'investissement (US-11) : ouverte par « Investir » (Catalogue, Fiche,
            Comparateur), puis suivi du dossier créé */}
          <Route path="/investir/:id" element={proteger(<Investir />)} />
          <Route path="/demandes/:id" element={proteger(<SuiviDemande />)} />
          {/* Comparateur (US-04) : SCPI pré-sélectionnées par ?scpi=<id>,<id>,<id> (C1) */}
          <Route path="/comparaison" element={proteger(<Comparateur />)} />
          {/* Simulation (US-08) : lignes pré-remplies par ?scpi=<id>:<parts>,… (C1) */}
          <Route path="/simulation" element={proteger(<Simulation />)} />
          {/* Mes simulations : simulations enregistrées depuis l'écran Simuler */}
          <Route path="/simulations" element={proteger(<MesSimulations />)} />
          {/* Page Profil, en lecture seule : ouverte par les initiales de la sidebar */}
          <Route path="/profil" element={proteger(<Profil />)} />
          {/* Mise à jour du profil investisseur (US-05d), non bloquante : profil existant */}
          <Route path={CHEMIN_MISE_A_JOUR} element={proteger(<MiseAJourProfil />)} />
          {/* Mes informations fiscales (US-06, SCPI-255) : « Infos fiscales » en bas du menu */}
          <Route path="/fiscalite" element={proteger(<InformationsFiscales />)} />
          {/* Portefeuille (epic SCPI-247) : US-20 « Mes investissements » */}
          <Route path="/portefeuille" element={proteger(<Portefeuille />)} />
          {/* US-17 : programmer un versement (C1 : ?scpi=<id> présélectionne la SCPI) */}
          <Route path="/versements/nouveau" element={proteger(<ProgrammerVersement />)} />
          {/* Écrans du sprint 2 pas encore développés (EN-03) */}
          {ECRANS_A_VENIR.map(({ chemin, titre, actif }) => (
            <Route
              key={chemin}
              path={chemin}
              element={proteger(<PageBientot titre={titre} actif={actif} />)}
            />
          ))}
          <Route path="/indicateurs" element={<Indicateurs />} />
          {/* Outil de test de l'import du catalogue (dev et poste uniquement, sans connexion) */}
          <Route path={CHEMIN_IMPORT_CATALOGUE} element={<ImportCatalogue />} />
          {/* Boîte de réception de la SCPI simulée (societe-gestion ; dev et poste uniquement) */}
          <Route path={CHEMIN_BOITE_SCPI} element={<BoiteScpi />} />
          <Route path={CHEMIN_MA_BANQUE} element={<MaBanque />} />
          {/* Pages légales du pied de page (US-01b) */}
          <Route path="/mentions-legales" element={<MentionsLegales />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/cgu" element={<Cgu />} />
          <Route path="/confidentialite" element={<Confidentialite />} />
          {/* Accueil, et toute adresse inconnue */}
          <Route path="*" element={entreePublique(<App />)} />
        </Routes>
      </ViewTransition>
    </Suspense>
  );
}
