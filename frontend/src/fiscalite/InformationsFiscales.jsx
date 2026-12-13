// Écran « Mes informations fiscales » (US-06, SCPI-255), ouvert par « Infos fiscales » en
// bas du menu (/fiscalite) : revenu net imposable annuel du foyer, situation familiale
// (seul, en couple) et nombre d'enfants à charge, tous obligatoires.
//   - « Enregistrer » : sauvegarde et confirme ; valeurs ré-affichées à la visite suivante ;
//   - « Effacer mes informations » (en bas de la carte, seulement si des informations sont
//     enregistrées) : suppression après confirmation, le formulaire redevient vide.
// Indépendant du KYC : la situation familiale du KYC n'est pas reprise.
// AN-34 : pour une personne seule avec au moins un enfant, question « Vivez-vous seul(e) avec
// vos enfants ? » (parent isolé, case T : + 0,5 part), obligatoire quand elle est posée.
// Mise en page (maquette BA, sur toute la largeur de l'écran) : bandeau « Infos fiscales »,
// carte « Mon foyer fiscal » (une ligne par information : libellé à gauche, saisie à droite)
// et, à sa droite, la carte « Votre foyer fiscal » (récapitulatif et parts de quotient
// familial). AN-48 : le récapitulatif n'affiche que les informations enregistrées (réponse
// du backend), jamais la saisie en cours.
// US-07 (SCPI-256) : dessous, le bloc « Estimation fiscale de mes revenus de SCPI »
// (EstimationFiscale.jsx), calculé à l'ouverture puis après chaque enregistrement ou
// effacement (choix du BA : il reflète les informations enregistrées, pas la saisie).
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { deconnecter } from '../auth.js';
import BandeauPage from '../navigation/BandeauPage.jsx';
import Confirmation from '../navigation/Confirmation.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { lireRetour } from '../navigation/retour.js';
import { accord } from '../utils/pluriel.js';
import EstimationFiscale from './EstimationFiscale.jsx';
import { estimerPortefeuille } from './estimation.js';
import Pastille from './Pastille.jsx';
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

// Ligne de la carte (maquette BA) : libellé et aide à gauche, saisie à droite, message
// d'erreur dessous
function Ligne({ idLibelle, libelle, pour, aide, erreur, idErreur, children }) {
  const Libelle = pour ? 'label' : 'span';
  return (
    <div className="fiscalite__ligne">
      <div className="fiscalite__intitule">
        <Libelle id={idLibelle} className="fiscalite__libelle" htmlFor={pour}>
          {libelle}
        </Libelle>
        {aide && <p className="fiscalite__aide">{aide}</p>}
      </div>
      <div className="fiscalite__controle">{children}</div>
      <p id={idErreur} className="fiscalite__erreur">
        {erreur}
      </p>
    </div>
  );
}

// Carte « Votre foyer fiscal » (maquette BA), à droite du formulaire : informations
// ENREGISTRÉES (AN-48 : jamais la saisie en cours), « — » si absentes ; elle change après
// « Enregistrer » réussi ou « Effacer ».
function Recapitulatif({ informations }) {
  const situation = SITUATIONS.find(({ valeur }) => valeur === informations?.situationFamiliale);
  const enfants = informations?.nombreEnfants ?? 0;
  const parentIsole =
    informations?.parentIsole === true &&
    parentIsolePossible(informations.situationFamiliale, enfants);
  const parts = informations
    ? nombreParts(informations.situationFamiliale, enfants, parentIsole)
    : null;
  return (
    <aside className="fiscalite__recap" aria-labelledby="titre-recap">
      <h2 id="titre-recap" className="fiscalite__titre">
        <Pastille ton="violet">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 7.5h.01" />
        </Pastille>
        Votre foyer fiscal
      </h2>
      <dl className="fiscalite__recap-valeurs">
        <div>
          <dt>Revenu net imposable</dt>
          <dd>
            {informations ? `${formaterRevenu(String(informations.revenuNetImposable))} €` : '—'}
          </dd>
        </div>
        <div>
          <dt>Situation</dt>
          <dd>{situation?.libelle ?? '—'}</dd>
        </div>
        <div>
          <dt>Enfants à charge</dt>
          <dd>{informations ? enfants : '—'}</dd>
        </div>
        {parentIsole && (
          <div>
            <dt>Parent isolé</dt>
            <dd>Oui</dd>
          </div>
        )}
      </dl>
      <p className="fiscalite__parts">
        <strong>{parts === null ? '—' : parts.toLocaleString('fr-FR')}</strong>
        <span>{accord(parts ?? 2, 'part')} de quotient familial</span>
      </p>
      <p className="fiscalite__recap-note">
        Ces valeurs servent au calcul de l’estimation fiscale de vos revenus de SCPI (taux marginal
        et taux moyen).
      </p>
    </aside>
  );
}

export default function InformationsFiscales({
  lire = lireInformationsFiscales,
  enregistrer = enregistrerInformationsFiscales,
  effacer = effacerInformationsFiscales,
  estimer = estimerPortefeuille,
  seDeconnecter = quitterParDefaut,
  chargerIdentite,
}) {
  // ?retour= : écran ouvert depuis Simuler (cadre « Ma fiscalité ») : « ← Retour à la
  // simulation » dans le bandeau, comme « ← Retour au catalogue » de la fiche SCPI. Ouvert
  // par le menu : pas de bouton (navigation/retour.js)
  const [parametres] = useSearchParams();
  const [retour] = useState(() => lireRetour(parametres.get('retour')));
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
        {/* Maquette BA : carte « Mon foyer fiscal » à gauche, « Votre foyer fiscal » à
            droite ; messages dessous, puis l'estimation sur toute la largeur */}
        <div className="fiscalite">
          <form
            className="fiscalite__carte"
            aria-label={TITRE}
            onSubmit={surEnregistrer}
            noValidate
          >
            <h2 className="fiscalite__titre">
              <Pastille ton="bleu">
                <path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10" />
              </Pastille>
              Mon foyer fiscal
            </h2>
            <div className="fiscalite__lignes">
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
            </div>

            <div className="fiscalite__pied">
              {enregistrees !== null && (
                <button
                  ref={boutonEffacer}
                  type="button"
                  className="fiscalite__effacer"
                  disabled={envoiEnCours}
                  onClick={() => setConfirmer(true)}
                >
                  Effacer mes informations
                </button>
              )}
              <button type="submit" className="fiscalite__enregistrer" disabled={envoiEnCours}>
                {envoiEnCours ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
          <Recapitulatif informations={enregistrees} />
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

  return (
    <PageApplication
      titre={TITRE}
      actif="fiscalite"
      seDeconnecter={seDeconnecter}
      chargerIdentite={chargerIdentite}
      bandeau={
        // Maquette BA : sur-titre et titre seuls ; le résumé est dans « Votre foyer fiscal »
        <BandeauPage retour={retour} titre={TITRE} surtitre="Infos fiscales" />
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
