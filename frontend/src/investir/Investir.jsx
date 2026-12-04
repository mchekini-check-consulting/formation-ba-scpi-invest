// Écran « Investir » (US-11, SCPI-259), à l'adresse /investir/<id de la SCPI> : ouvert par
// les boutons « Investir » du Catalogue, de la Fiche et du Comparateur. Maquette validée
// par le BA, sur le modèle de la Fiche (bandeau bleu commun, cartes) :
//   - rappel de la SCPI dans le bandeau : société de gestion, prix de part, minimum, frais de
//     souscription (pastilles), « Simuler cet investissement » et « Comparer » ;
//   - nombre de parts (chiffres seulement), jauge du minimum, type d'investissement ;
//   - correction US-11 : en nue-propriété ou usufruit, durée du démembrement parmi celles de
//     la SCPI et prix de part après décote ; types démembrés grisés si la SCPI n'en propose pas ;
//   - récapitulatif mis à jour pendant la saisie, montant dans le bandeau ;
//   - « Valider ma demande » (inactif tant que la saisie est refusée) crée le dossier puis
//     ouvre son suivi (/demandes/<id>), au statut « Demande envoyée ».
// Les règles sont refaites par le backend (backend/src/demandes/service.ts).
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { deconnecter } from '../auth.js';
import { lireFiche } from '../fiche/api.js';
import { liens } from '../fiche/donnees.js';
import { LienInterne } from '../MiseEnPage.jsx';
import BandeauPage from '../navigation/BandeauPage.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { formaterEuros, formaterTaux, NON_COMMUNIQUE } from '../utils/format.js';
import { pluriel } from '../utils/pluriel.js';
import { creerDemande } from './api.js';
import {
  chiffresSeulement,
  dureesProposees,
  evaluer,
  KYC_NON_VALIDE,
  libelleDuree,
  libelleType,
  NON_PROPOSE,
  partsInitiales,
  prixPartChoisi,
  TYPE_PAR_DEFAUT,
  TYPES,
  typePropose,
} from './demande.js';
import { Icone } from './Elements.jsx';
import '../fiche/fiche.css';
import './investir.css';

function naviguer(url) {
  window.location.assign(url);
}

// Bandeau commun (maquette « en-têtes homogènes ») : rappel de la SCPI en pastilles (prix de
// part, minimum, frais : décision PO, plus de cartes de chiffres clés dans le corps), montant
// de la demande à droite, « Simuler » et « Comparer » vers les mêmes adresses que la Fiche
function BandeauInvestir({ fiche, montant }) {
  const adresses = liens(fiche);
  const minimum = fiche.minimumParts
    ? `Minimum ${formaterEuros(fiche.minimum)} · ${pluriel(fiche.minimumParts, 'part')}`
    : `Minimum ${formaterEuros(fiche.minimum)}`;
  return (
    <BandeauPage
      retour={{ to: `/catalogue/${fiche.id}`, libelle: 'Retour à la fiche' }}
      surtitre={
        <>
          Société de gestion · <strong>{fiche.gerant ?? NON_COMMUNIQUE}</strong>
        </>
      }
      titre={`Investir dans ${fiche.nom}`}
      pastilles={[
        { libelle: 'Demande de souscription' },
        {
          libelle: `Prix de part ${fiche.prixPart ? formaterEuros(fiche.prixPart.valeur) : NON_COMMUNIQUE}`,
        },
        { libelle: minimum },
        { libelle: `Frais de souscription ${formaterTaux(fiche.fraisSouscription)}` },
      ]}
      chiffre={{ libelle: 'Montant de votre demande', valeur: formaterEuros(montant) }}
      actions={
        <>
          <LienInterne to={adresses.simuler} className="fiche__bouton">
            Simuler cet investissement
          </LienInterne>
          <LienInterne to={adresses.comparer} className="fiche__bouton">
            Comparer
          </LienInterne>
        </>
      }
    />
  );
}

function Jauge({ fiche, evaluation }) {
  if (evaluation.progression === null) return null;
  return (
    <div className="investir__jauge">
      <p>
        <span>
          Minimum à investir : <strong>{formaterEuros(fiche.minimum)}</strong>
          {fiche.minimumParts ? `, soit ${pluriel(fiche.minimumParts, 'part')}` : ''}
        </span>
        <strong
          className={evaluation.minimumAtteint ? 'investir__atteint' : 'investir__atteint--non'}
        >
          {evaluation.minimumAtteint ? 'Atteint' : 'Non atteint'}
        </strong>
      </p>
      <span className="investir__barre" aria-hidden="true">
        <span
          className={evaluation.minimumAtteint ? undefined : 'investir__barre--non'}
          style={{ width: `${evaluation.progression}%` }}
        />
      </span>
    </div>
  );
}

// Correction US-11 : nue-propriété et usufruit grisés pour une SCPI sans démembrement
function TypeInvestissement({ fiche, type, choisir }) {
  return (
    <fieldset className="investir__types">
      <legend>Type d’investissement</legend>
      <div className="investir__tuiles">
        {TYPES.map((t) => {
          const propose = typePropose(fiche, t.id);
          const classes = [
            'investir__tuile',
            `investir__tuile--${t.id}`,
            t.id === type && 'investir__tuile--choisie',
            !propose && 'investir__tuile--indisponible',
          ].filter(Boolean);
          return (
            <label key={t.id} className={classes.join(' ')}>
              <span className="investir__tuile-haut">
                <span className="investir__tuile-icone">
                  <Icone nom={t.id} />
                </span>
                <input
                  type="radio"
                  name="type"
                  value={t.id}
                  checked={t.id === type}
                  disabled={!propose}
                  onChange={() => choisir(t.id)}
                />
              </span>
              <strong>{t.libelle}</strong>
              <span className="investir__tuile-texte">{propose ? t.texte : NON_PROPOSE}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// Correction US-11 : durée du démembrement, chacune avec le prix d'une part pour le type
// choisi (nue-propriété : moins chère quand la durée s'allonge ; usufruit : l'inverse)
function DureeDemembrement({ fiche, type, duree, choisir }) {
  return (
    <fieldset className="investir__durees">
      <legend>Durée du démembrement</legend>
      <div className="investir__durees-choix">
        {dureesProposees(fiche).map((d) => (
          <label
            key={d.duree}
            className={
              d.duree === duree ? 'investir__duree investir__duree--choisie' : 'investir__duree'
            }
          >
            <input
              type="radio"
              name="duree"
              value={d.duree}
              checked={d.duree === duree}
              onChange={() => choisir(d.duree)}
            />
            <strong>{libelleDuree(d.duree)}</strong>
            <span>{formaterEuros(prixPartChoisi(fiche, type, d.duree))} la part</span>
          </label>
        ))}
      </div>
      <p className="investir__aide">
        {type === 'nue_propriete'
          ? 'Plus la durée est longue, moins la part coûte : vous ne percevez pas les revenus pendant cette durée.'
          : 'Plus la durée est longue, plus la part coûte : vous percevez les revenus pendant cette durée seulement.'}
      </p>
    </fieldset>
  );
}

// couleur : celle d'une ligne « Frais et conditions » de la Fiche (fiche.css)
function Ligne({ icone, couleur, libelle, valeur }) {
  return (
    <div className={`fiche__condition fiche__condition--${couleur}`}>
      <dt>
        <span className="fiche__condition-icone">
          <Icone nom={icone} />
        </span>
        {libelle}
      </dt>
      <dd>{valeur}</dd>
    </div>
  );
}

function Recapitulatif({ fiche, evaluation, type, duree, envoi, erreurEnvoi, valider }) {
  const demembre = type !== 'pleine_propriete';
  return (
    <section className="fiche__carte-blanche fiche__frais investir__recap" aria-labelledby="recap">
      <h2 id="recap" className="fiche__titre-section">
        Récapitulatif
      </h2>
      <dl className="investir__lignes">
        <Ligne icone="reconstitution" couleur="reconstitution" libelle="SCPI" valeur={fiche.nom} />
        <Ligne
          icone="capitalisation"
          couleur="gestion"
          libelle="Nombre de parts"
          valeur={evaluation.nombre > 0 ? evaluation.nombre : '—'}
        />
        <Ligne
          icone="prix"
          couleur="souscription"
          libelle={demembre ? 'Prix de part après décote' : 'Prix de part'}
          valeur={evaluation.prix !== null ? formaterEuros(evaluation.prix) : NON_COMMUNIQUE}
        />
        <Ligne
          icone="gestion"
          couleur="frequence"
          libelle="Type d’investissement"
          valeur={libelleType(type)}
        />
        {demembre && (
          <Ligne
            icone="horloge"
            couleur="gestion"
            libelle="Durée du démembrement"
            valeur={duree !== null ? libelleDuree(duree) : '—'}
          />
        )}
        <Ligne
          icone="souscription"
          couleur="cashback"
          libelle="Frais de souscription"
          valeur={formaterTaux(fiche.fraisSouscription)}
        />
      </dl>
      <p className="investir__montant">
        <span>Montant</span>
        <strong>{formaterEuros(evaluation.montant)}</strong>
      </p>
      {erreurEnvoi && (
        <p className="compte__alerte" role="alert">
          {erreurEnvoi}
        </p>
      )}
      {erreurEnvoi === KYC_NON_VALIDE && (
        <LienInterne to="/connaissance-client" className="compte__bouton">
          Compléter mon KYC
        </LienInterne>
      )}
      <button
        type="button"
        className="investir__valider"
        disabled={evaluation.erreur !== '' || envoi}
        onClick={valider}
      >
        {envoi ? 'Envoi en cours…' : 'Valider ma demande →'}
      </button>
    </section>
  );
}

function Saisie({ fiche, envoyer, page }) {
  const [parts, setParts] = useState(() => partsInitiales(fiche));
  const [type, setType] = useState(TYPE_PAR_DEFAUT);
  const [duree, setDuree] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreurEnvoi, setErreurEnvoi] = useState('');
  const demembre = type !== 'pleine_propriete';
  const evaluation = evaluer(parts, fiche, type, demembre ? duree : null);

  // Correction US-11 : en nue-propriété ou usufruit, la plus courte durée est proposée
  // d'abord (gardée si l'investisseur passe de l'un à l'autre)
  function choisirType(nouveau) {
    setType(nouveau);
    setErreurEnvoi('');
    const durees = dureesProposees(fiche);
    if (nouveau !== 'pleine_propriete' && !durees.some((d) => d.duree === duree)) {
      setDuree(durees[0]?.duree ?? null);
    }
  }

  async function valider() {
    setEnvoi(true);
    setErreurEnvoi('');
    try {
      await envoyer({
        scpiId: fiche.id,
        nombreParts: evaluation.nombre,
        type,
        ...(demembre && { dureeDemembrement: duree }),
      });
    } catch (err) {
      // 403 : KYC non validé (vérifié par le backend, même si l'écran a été contourné)
      setErreurEnvoi(err.status === 403 ? KYC_NON_VALIDE : err.message);
      setEnvoi(false);
    }
  }

  return page(
    <BandeauInvestir fiche={fiche} montant={evaluation.montant} />,
    <div className="fiche investir">
      <div className="investir__colonnes">
        <section className="fiche__carte-blanche investir__demande" aria-labelledby="demande">
          <h2 id="demande" className="fiche__titre-section">
            Votre demande
          </h2>
          <div className="investir__parts">
            <label htmlFor="parts">Nombre de parts</label>
            <input
              id="parts"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={parts}
              onChange={(e) => {
                setParts(chiffresSeulement(e.target.value));
                setErreurEnvoi('');
              }}
              aria-invalid={evaluation.erreur !== ''}
              aria-describedby="parts-aide"
            />
            {evaluation.erreur && (
              <p className="investir__erreur" role="alert">
                {evaluation.erreur}
              </p>
            )}
            <Jauge fiche={fiche} evaluation={evaluation} />
            <p id="parts-aide" className="investir__aide">
              Nombre entier, chiffres uniquement : une virgule, un point ou une lettre ne s’écrivent
              pas.
            </p>
          </div>
          <TypeInvestissement fiche={fiche} type={type} choisir={choisirType} />
          {demembre && (
            <DureeDemembrement
              fiche={fiche}
              type={type}
              duree={duree}
              choisir={(d) => {
                setDuree(d);
                setErreurEnvoi('');
              }}
            />
          )}
        </section>
        <Recapitulatif
          fiche={fiche}
          evaluation={evaluation}
          type={type}
          duree={duree}
          envoi={envoi}
          erreurEnvoi={erreurEnvoi}
          valider={valider}
        />
      </div>
    </div>,
  );
}

export default function Investir({
  lire = lireFiche,
  creer = creerDemande,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
}) {
  const { id } = useParams();
  const ouvrir = useNavigate();
  const [etat, setEtat] = useState({ id: null, fiche: null, absente: '', alerte: '' });

  useEffect(() => {
    let actif = true;
    lire(id)
      .then((fiche) => actif && setEtat({ id, fiche, absente: '', alerte: '' }))
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) allerA('/connexion');
        else if (err.status === 404) setEtat({ id, fiche: null, absente: err.message, alerte: '' });
        else setEtat({ id, fiche: null, absente: '', alerte: err.message });
      });
    return () => {
      actif = false;
    };
  }, [id, lire, allerA]);

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  // Règle 6 : dossier créé -> son suivi, avec le message de transmission
  async function envoyer(saisie) {
    const dossier = await creer(saisie);
    ouvrir(`/demandes/${dossier.id}`, { state: { transmise: true } });
  }

  const { fiche, absente, alerte } =
    etat.id === id ? etat : { fiche: null, absente: '', alerte: '' };
  // Mise en page commune (menu, pied de page) ; bandeau : en-tête propre à l'écran
  const page = (bandeau, contenu) => (
    <PageApplication
      titre="Investir"
      actif="catalogue"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      bandeau={bandeau}
    >
      {contenu}
    </PageApplication>
  );

  if (fiche) return <Saisie key={fiche.id} fiche={fiche} envoyer={envoyer} page={page} />;
  if (absente) {
    return page(
      <div className="fiche__absente">
        <h1 id="titre-page" className="application__titre">
          {absente}
        </h1>
        <LienInterne to="/catalogue" className="compte__bouton">
          Retour au catalogue
        </LienInterne>
      </div>,
    );
  }
  return page(
    undefined,
    alerte ? (
      <p className="compte__alerte" role="alert">
        {alerte}
      </p>
    ) : (
      <p className="compte__texte">Chargement…</p>
    ),
  );
}
