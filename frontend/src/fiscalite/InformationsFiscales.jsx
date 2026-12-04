// Écran « Mes informations fiscales » (US-06, SCPI-255), ouvert par « Infos fiscales » en
// bas du menu (/fiscalite) : revenu net imposable annuel du foyer, situation familiale
// (seul, en couple) et nombre d'enfants à charge, tous obligatoires.
//   - « Enregistrer » : sauvegarde et confirme ; valeurs ré-affichées à la visite suivante ;
//   - « Effacer mes informations » (dans le bandeau, seulement si des informations sont
//     enregistrées) : suppression après confirmation, le formulaire redevient vide.
// Indépendant du KYC : la situation familiale du KYC n'est pas reprise.
// AN-34 : pour une personne seule avec au moins un enfant, question « Vivez-vous seul(e) avec
// vos enfants ? » (parent isolé, case T : + 0,5 part), obligatoire quand elle est posée.
// Mise en page (maquettes « en-têtes homogènes ») : bandeau commun (BandeauPage) avec le
// résumé du foyer en pastilles (situation, enfants, parent isolé, TMI, taux moyen) et le
// nombre de parts en chiffre clé ; dessous, la carte du formulaire, une ligne par
// information (décision PO : plus de carte « Votre foyer fiscal »). AN-48 : le résumé
// n'affiche que les informations enregistrées (réponse du backend), jamais la saisie en
// cours : il change seulement après « Enregistrer » réussi (avec son message) ou « Effacer ».
// US-07 (SCPI-256) : dessous, le bloc « Estimation fiscale de mes revenus de SCPI »
// (EstimationFiscale.jsx), calculé à l'ouverture puis après chaque enregistrement ou
// effacement (choix du BA : il reflète les informations enregistrées, pas la saisie).
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { deconnecter } from '../auth.js';
import BandeauPage from '../navigation/BandeauPage.jsx';
import Confirmation from '../navigation/Confirmation.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { formaterTaux } from '../utils/format.js';
import { pluriel } from '../utils/pluriel.js';
import EstimationFiscale from './EstimationFiscale.jsx';
import { estimerPortefeuille, libelleTmi } from './estimation.js';
import {
  MESSAGE_EFFACEES,
  MESSAGE_ENREGISTREES,
  QUESTION_PARENT_ISOLE,
  REPONSES_PARENT_ISOLE,
  SITUATIONS,
  VIDE,
  effacerInformationsFiscales,
  enregistrerInformationsFiscales,
  formaterRevenu,
  lireInformationsFiscales,
  nombreParts,
  parentIsolePossible,
  verifier,
  versFormulaire,
} from './informations.js';
import './fiscalite.css';
import './estimation.css';

export const TITRE = 'Mes informations fiscales';
const ECHEC_CHARGEMENT =
  'Vos informations fiscales n’ont pas pu être chargées. Réessayez dans quelques instants.';

async function quitterParDefaut() {
  await deconnecter();
  window.location.assign('/');
}

// Ligne de la carte : libellé et aide à gauche, saisie et message d'erreur à droite
function Ligne({ idLibelle, libelle, pour, aide, erreur, idErreur, children }) {
  const Libelle = pour ? 'label' : 'span';
  return (
    <div className="fiscalite__ligne">
      <div>
        <Libelle id={idLibelle} className="fiscalite__libelle" htmlFor={pour}>
          {libelle}
        </Libelle>
        {aide && <p className="fiscalite__aide">{aide}</p>}
      </div>
      <div>
        {children}
        <p id={idErreur} className="fiscalite__erreur">
          {erreur}
        </p>
      </div>
    </div>
  );
}

// Bandeau (maquette « en-têtes homogènes ») : résumé des informations ENREGISTRÉES
// (AN-48 : jamais la saisie en cours) ; TMI et taux moyen viennent de l'estimation, calculée
// sur ces mêmes informations, et ne sont affichés qu'une fois le calcul à jour.
function resumeFiscal(informations, estimation) {
  if (!informations) return { pastilles: [{ libelle: 'Non renseignées' }], chiffre: undefined };
  const { situationFamiliale } = informations;
  const enfants = informations.nombreEnfants ?? 0;
  const parentIsole = informations.parentIsole === true;
  const situation = SITUATIONS.find(({ valeur }) => valeur === situationFamiliale);
  const pastilles = [];
  if (situation) pastilles.push({ libelle: situation.libelle });
  pastilles.push({ libelle: `${pluriel(enfants, 'enfant')} à charge` });
  if (parentIsole && parentIsolePossible(situationFamiliale, enfants)) {
    pastilles.push({ libelle: 'Parent isolé' });
  }
  const foyer = estimation?.avecInformations ? estimation.foyer : null;
  if (foyer) {
    const avecScpi = estimation.avecScpi ?? foyer;
    pastilles.push({ libelle: `TMI ${libelleTmi(foyer.tmi, avecScpi.tmi)}` });
    pastilles.push({ libelle: `Taux moyen ${formaterTaux(avecScpi.tauxMoyen)}` });
  }
  const parts = nombreParts(situationFamiliale, enfants, parentIsole);
  return {
    pastilles,
    chiffre:
      parts === null
        ? undefined
        : { libelle: 'Parts de quotient familial', valeur: parts.toLocaleString('fr-FR') },
  };
}

export default function InformationsFiscales({
  lire = lireInformationsFiscales,
  enregistrer = enregistrerInformationsFiscales,
  effacer = effacerInformationsFiscales,
  estimer = estimerPortefeuille,
  seDeconnecter = quitterParDefaut,
  chargerIdentite,
}) {
  const [chargement, setChargement] = useState(true);
  const [echecChargement, setEchecChargement] = useState(false);
  const [valeurs, setValeurs] = useState(VIDE);
  // Informations enregistrées en base (réponse du backend), null s'il n'y en a pas :
  // alimentent le récapitulatif (AN-48) ; « Effacer mes informations » proposé si présentes
  const [enregistrees, setEnregistrees] = useState(null);
  const [erreurs, setErreurs] = useState({});
  const [succes, setSucces] = useState('');
  const [alerte, setAlerte] = useState('');
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const boutonEffacer = useRef(null);
  const id = useId();
  // US-07 : estimation fiscale du portefeuille ; etat : 'chargement' | 'echec' | 'pret'
  const [estimation, setEstimation] = useState({ etat: 'chargement', valeur: null });
  // Seule la dernière demande compte (enregistrements rapprochés, écran quitté)
  const derniereEstimation = useRef(0);

  const demanderEstimation = useCallback(() => {
    const numero = ++derniereEstimation.current;
    estimer()
      .then((valeur) => {
        if (numero === derniereEstimation.current) setEstimation({ etat: 'pret', valeur });
      })
      .catch(() => {
        if (numero === derniereEstimation.current) setEstimation({ etat: 'echec', valeur: null });
      });
  }, [estimer]);

  // À l'ouverture : l'état initial est déjà « chargement »
  useEffect(() => {
    demanderEstimation();
    return () => {
      derniereEstimation.current += 1;
    };
  }, [demanderEstimation]);

  // Après « Enregistrer » ou « Effacer »
  function recalculer() {
    setEstimation((avant) => ({ ...avant, etat: 'chargement' }));
    demanderEstimation();
  }

  useEffect(() => {
    let actif = true;
    lire()
      .then((informations) => {
        if (!actif) return;
        setValeurs(versFormulaire(informations));
        setEnregistrees(informations ?? null);
      })
      .catch(() => actif && setEchecChargement(true))
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [lire]);

  function changer(champ, valeur) {
    const apres = { ...valeurs, [champ]: valeur };
    // Question « parent isolé » masquée (couple, 0 enfant) : sa réponse et son erreur
    // sont oubliées
    const masquee = !parentIsolePossible(apres.situationFamiliale, apres.nombreEnfants);
    if (masquee) apres.parentIsole = '';
    setValeurs(apres);
    setErreurs((avant) => ({
      ...avant,
      [champ]: undefined,
      ...(masquee && { parentIsole: undefined }),
    }));
    setSucces('');
    setAlerte('');
  }

  const enfants = Number(valeurs.nombreEnfants) || 0;

  async function surEnregistrer(evenement) {
    evenement.preventDefault();
    if (envoiEnCours) return;
    setSucces('');
    setAlerte('');
    const resultat = verifier(valeurs);
    if (resultat.erreurs) {
      setErreurs(resultat.erreurs);
      return;
    }
    setErreurs({});
    setEnvoiEnCours(true);
    try {
      const enregistreesParLeBackend = await enregistrer(resultat.informations);
      setValeurs(versFormulaire(enregistreesParLeBackend));
      setEnregistrees(enregistreesParLeBackend);
      setSucces(MESSAGE_ENREGISTREES);
      recalculer();
    } catch (err) {
      setAlerte(err.message);
    } finally {
      setEnvoiEnCours(false);
    }
  }

  async function surEffacer() {
    setConfirmer(false);
    setSucces('');
    setAlerte('');
    setEnvoiEnCours(true);
    try {
      await effacer();
      setValeurs(VIDE);
      setErreurs({});
      setEnregistrees(null);
      setSucces(MESSAGE_EFFACEES);
      recalculer();
    } catch (err) {
      setAlerte(err.message);
    } finally {
      setEnvoiEnCours(false);
    }
  }

  const idErreur = (champ) => `${id}-${champ}-erreur`;

  let contenu;
  if (chargement) {
    contenu = <p role="status">Chargement…</p>;
  } else if (echecChargement) {
    contenu = (
      <p className="compte__alerte" role="alert">
        {ECHEC_CHARGEMENT}
      </p>
    );
  } else {
    contenu = (
      <>
        {/* Carte du formulaire ; messages dessous */}
        <div className="fiscalite">
          <form
            className="fiscalite__carte"
            aria-label={TITRE}
            onSubmit={surEnregistrer}
            noValidate
          >
            <Ligne
              libelle="Revenu net imposable du foyer"
              pour="revenuNetImposable"
              aide="Par an, indiqué sur votre dernier avis d’impôt."
              erreur={erreurs.revenuNetImposable}
              idErreur={idErreur('revenuNetImposable')}
            >
              <div
                className={`fiscalite__saisie${erreurs.revenuNetImposable ? ' fiscalite__saisie--invalide' : ''}`}
              >
                <input
                  id="revenuNetImposable"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  aria-invalid={erreurs.revenuNetImposable ? 'true' : undefined}
                  aria-describedby={idErreur('revenuNetImposable')}
                  disabled={envoiEnCours}
                  value={valeurs.revenuNetImposable}
                  onChange={(e) => changer('revenuNetImposable', e.target.value)}
                  onBlur={(e) => {
                    // Espaces de milliers en quittant le champ, sans effacer erreur ni message
                    const formate = formaterRevenu(e.target.value);
                    setValeurs((avant) => ({ ...avant, revenuNetImposable: formate }));
                  }}
                />
                <span className="fiscalite__unite" aria-hidden="true">
                  € / an
                </span>
              </div>
            </Ligne>

            <Ligne
              idLibelle={`${id}-situation`}
              libelle="Situation familiale"
              aide="Pour le calcul du nombre de parts."
              erreur={erreurs.situationFamiliale}
              idErreur={idErreur('situationFamiliale')}
            >
              <div
                className="fiscalite__segments"
                role="group"
                aria-labelledby={`${id}-situation`}
                aria-describedby={idErreur('situationFamiliale')}
              >
                {SITUATIONS.map(({ valeur, libelle }) => (
                  <button
                    key={valeur}
                    type="button"
                    aria-pressed={valeurs.situationFamiliale === valeur}
                    disabled={envoiEnCours}
                    onClick={() => changer('situationFamiliale', valeur)}
                  >
                    {libelle}
                  </button>
                ))}
              </div>
            </Ligne>

            <Ligne
              idLibelle={`${id}-enfants`}
              libelle="Enfants à charge"
              erreur={erreurs.nombreEnfants}
              idErreur={idErreur('nombreEnfants')}
            >
              <div className="fiscalite__compteur" role="group" aria-labelledby={`${id}-enfants`}>
                <button
                  type="button"
                  aria-label="Un enfant de moins"
                  disabled={envoiEnCours || enfants === 0}
                  onClick={() => changer('nombreEnfants', String(enfants - 1))}
                >
                  −
                </button>
                <output aria-live="polite">{enfants}</output>
                <button
                  type="button"
                  aria-label="Un enfant de plus"
                  disabled={envoiEnCours}
                  onClick={() => changer('nombreEnfants', String(enfants + 1))}
                >
                  +
                </button>
              </div>
            </Ligne>

            {parentIsolePossible(valeurs.situationFamiliale, enfants) && (
              <Ligne
                idLibelle={`${id}-parent-isole`}
                libelle={QUESTION_PARENT_ISOLE}
                aide="Parent isolé (case T) : une demi-part supplémentaire."
                erreur={erreurs.parentIsole}
                idErreur={idErreur('parentIsole')}
              >
                <fieldset
                  className="fiscalite__segments"
                  aria-labelledby={`${id}-parent-isole`}
                  aria-describedby={idErreur('parentIsole')}
                >
                  {REPONSES_PARENT_ISOLE.map(({ valeur, libelle }) => (
                    <button
                      key={valeur}
                      type="button"
                      aria-pressed={valeurs.parentIsole === valeur}
                      disabled={envoiEnCours}
                      onClick={() => changer('parentIsole', valeur)}
                    >
                      {libelle}
                    </button>
                  ))}
                </fieldset>
              </Ligne>
            )}

            <div className="fiscalite__pied">
              <p className="fiscalite__confidentialite">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="11" width="16" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
                Données personnelles, utilisées uniquement pour cette estimation
              </p>
              <button type="submit" className="fiscalite__enregistrer" disabled={envoiEnCours}>
                {envoiEnCours ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
        {succes && (
          <p className="fiscalite__message fiscalite__message--succes" role="status">
            {succes}
          </p>
        )}
        {alerte && (
          <p className="compte__alerte fiscalite__message" role="alert">
            {alerte}
          </p>
        )}
        <EstimationFiscale etat={estimation.etat} estimation={estimation.valeur} />
      </>
    );
  }

  // Résumé du bandeau : rien pendant le chargement ou s'il a échoué ; TMI et taux moyen
  // seulement quand l'estimation est à jour des informations enregistrées
  const resume =
    chargement || echecChargement
      ? { pastilles: [], chiffre: undefined }
      : resumeFiscal(enregistrees, estimation.etat === 'pret' ? estimation.valeur : null);

  return (
    <PageApplication
      titre={TITRE}
      actif="fiscalite"
      seDeconnecter={seDeconnecter}
      chargerIdentite={chargerIdentite}
      bandeau={
        <BandeauPage
          titre={TITRE}
          soustitre="Elles servent uniquement à estimer l’impôt sur vos revenus de SCPI, à partir de votre situation réelle."
          pastilles={resume.pastilles}
          chiffre={resume.chiffre}
          actions={
            enregistrees !== null && (
              <button
                ref={boutonEffacer}
                type="button"
                className="fiche__bouton"
                disabled={envoiEnCours}
                onClick={() => setConfirmer(true)}
              >
                Effacer mes informations
              </button>
            )
          }
        />
      }
    >
      {contenu}
      {confirmer && (
        <Confirmation
          titre="Effacer vos informations fiscales ?"
          message="Elles seront définitivement supprimées."
          libelleOui="Effacer"
          libelleNon="Annuler"
          onOui={surEffacer}
          onNon={() => setConfirmer(false)}
          retour={boutonEffacer}
        />
      )}
    </PageApplication>
  );
}
