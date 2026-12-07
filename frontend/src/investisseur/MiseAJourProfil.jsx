// Mise à jour du profil investisseur (US-05d) : ouverte par « Mettre à jour mon profil »
// (page Profil) ou par le bandeau de rappel. Le formulaire en 5 étapes est pré-rempli avec
// les réponses actuelles et suit les mêmes règles de saisie (US-05a) ; à la fin,
// récapitulatif, certification et validation, puis nouveau profil (FinQuestionnaire.jsx).
// Non bloquant : la sidebar reste là. Les réponses en cours restent dans l'écran, rien
// n'est enregistré avant la validation : abandonner (ou changer d'écran) laisse l'ancien
// profil actif et inchangé.
// Bandeau commun (maquettes « en-têtes homogènes ») : retour au profil, profil actuel en
// surtitre, avertissement en sous-titre, étape courante en chiffre clé et « Abandonner la
// mise à jour » (remplacent l'ancien encadré d'avertissement).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { deconnecter } from '../auth.js';
import BandeauPage from '../navigation/BandeauPage.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { dateLongue } from '../profil/donnees.js';
import { pluriel } from '../utils/pluriel.js';
import { lireProfil, lireQuestionnaire, validerMiseAJour } from './api.js';
import { Progression, Question } from './FormulaireInvestisseur.jsx';
import { PROFILS } from './profils.js';
import {
  ETAPES,
  NOMBRE_ETAPES,
  erreursEtape,
  pourSaisie,
  questionsVisibles,
  reponsesAEnvoyer,
} from './questionnaire.js';
import FinQuestionnaire from './FinQuestionnaire.jsx';
import './investisseur.css';

function naviguer(url) {
  window.location.assign(url);
}

const TITRE = 'Mettre à jour mon profil investisseur';

// lire, valider, lireProfilActuel, seDeconnecter, allerA, chargerIdentite : remplacés dans
// les tests
export default function MiseAJourProfil({
  lire = lireQuestionnaire,
  valider = validerMiseAJour,
  lireProfilActuel = lireProfil,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
}) {
  const [etape, setEtape] = useState(null);
  const [reponses, setReponses] = useState({});
  const [erreurs, setErreurs] = useState({});
  const [alerte, setAlerte] = useState('');
  // Profil actuel (surtitre du bandeau) ; facultatif : son absence n'empêche rien
  const [profilActuel, setProfilActuel] = useState(null);

  useEffect(() => {
    document.title = 'SCPI Invest+ · Mise à jour du profil investisseur';
  }, []);

  useEffect(() => {
    let actif = true;
    lireProfilActuel()
      .then((profil) => actif && setProfilActuel(profil))
      .catch(() => {});
    return () => {
      actif = false;
    };
  }, [lireProfilActuel]);

  useEffect(() => {
    let actif = true;
    lire()
      .then((avancement) => {
        if (!actif) return;
        // Pas encore de profil validé : c'est le premier questionnaire (US-05a)
        if (!avancement.valide) {
          allerA('/formulaire-investisseur');
          return;
        }
        setReponses(pourSaisie(avancement.reponses));
        setEtape(1);
      })
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) {
          allerA('/connexion');
        } else {
          setAlerte(err.message);
        }
      });
    return () => {
      actif = false;
    };
  }, [lire, allerA]);

  // Réponses des 5 étapes au format du backend (montants en nombres)
  const aEnvoyer = useMemo(() => {
    const resultat = {};
    for (let n = 1; n <= NOMBRE_ETAPES; n += 1) {
      resultat[n] = reponsesAEnvoyer(n, reponses[n] ?? {});
    }
    return resultat;
  }, [reponses]);
  // Nouveau profil validé : le surtitre du bandeau (profil actuel) est relu
  const validerNouveauProfil = useCallback(async () => {
    const resultat = await valider(aEnvoyer);
    lireProfilActuel()
      .then(setProfilActuel)
      .catch(() => {});
    return resultat;
  }, [valider, aEnvoyer, lireProfilActuel]);

  const reponsesEtape = reponses[etape] ?? {};

  function changer(cle, valeur) {
    setReponses({ ...reponses, [etape]: { ...reponsesEtape, [cle]: valeur } });
    setErreurs({ ...erreurs, [cle]: undefined });
  }

  function suivant(event) {
    event.preventDefault();
    const trouvees = erreursEtape(etape, reponsesEtape);
    setErreurs(trouvees);
    if (Object.keys(trouvees).length === 0) setEtape(etape + 1);
  }

  function precedent() {
    setErreurs({});
    setEtape(etape - 1);
  }

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  let contenu;
  if (etape === null) {
    contenu = alerte ? (
      <p className="compte__alerte" role="alert">
        {alerte}
      </p>
    ) : (
      <p className="compte__texte">Chargement…</p>
    );
  } else if (etape > NOMBRE_ETAPES) {
    contenu = (
      <FinQuestionnaire
        intro="Votre nouveau profil investisseur"
        reponses={reponses}
        valider={validerNouveauProfil}
        modifier={() => setEtape(1)}
        destination="/profil"
        libelleBouton="Revenir à mon profil"
        allerA={allerA}
      />
    );
  } else {
    const { titre } = ETAPES[etape - 1];
    contenu = (
      <>
        <Progression etape={etape} />
        <form className="compte__form" aria-label={titre} onSubmit={suivant} noValidate>
          {questionsVisibles(etape, reponsesEtape).map((question) => (
            <Question
              key={question.cle}
              question={question}
              valeur={reponsesEtape[question.cle]}
              erreur={erreurs[question.cle]}
              changer={(valeur) => changer(question.cle, valeur)}
            />
          ))}
          <div className="navigation">
            {etape > 1 && (
              <button
                type="button"
                className="compte__bouton compte__bouton--secondaire"
                onClick={precedent}
              >
                Précédent
              </button>
            )}
            <button type="submit" className="compte__bouton">
              Suivant
            </button>
          </div>
        </form>
      </>
    );
  }

  // Profil actuel en surtitre (« Équilibré, validé le … ») s'il est connu
  const nomActuel = PROFILS[profilActuel?.profil]?.nom;
  const valideLe = dateLongue(profilActuel?.valideLe);
  let surtitre;
  if (nomActuel) {
    surtitre = (
      <>
        Profil actuel · <strong>{nomActuel}</strong>
        {valideLe && `, validé le ${valideLe}`}
      </>
    );
  }
  const enQuestionnaire = etape !== null && etape <= NOMBRE_ETAPES;

  return (
    <PageApplication
      titre={TITRE}
      actif="profil"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      sansRappel
      bandeau={
        <BandeauPage
          retour={{ to: '/profil', libelle: 'Retour à mon profil' }}
          surtitre={surtitre}
          titre={TITRE}
          soustitre="Votre profil actuel reste actif tant que vous n’avez pas validé le nouveau."
          pastilles={[
            { libelle: pluriel(NOMBRE_ETAPES, 'étape') },
            { libelle: 'Réponses actuelles pré-remplies' },
            { libelle: 'Rien n’est enregistré avant la validation' },
          ]}
          chiffre={
            enQuestionnaire
              ? { libelle: 'Étape', valeur: `${etape} / ${NOMBRE_ETAPES}` }
              : undefined
          }
          actions={
            <button type="button" className="fiche__bouton" onClick={() => allerA('/profil')}>
              Abandonner la mise à jour
            </button>
          }
        />
      }
    >
      <section
        className="compte__carte compte__carte--large mise-a-jour"
        aria-label="Questionnaire"
      >
        {contenu}
      </section>
    </PageApplication>
  );
}
