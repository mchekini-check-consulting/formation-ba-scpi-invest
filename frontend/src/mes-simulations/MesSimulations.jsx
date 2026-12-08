// Écran « Mes simulations » (/simulations, maquette A3), ouvert depuis l'écran Simulation
// (pas d'entrée propre dans le menu : « Simulation » y reste sélectionné) : simulations
// enregistrées depuis l'écran Simuler, recherche (nom de la simulation ou d'une SCPI), tri
// (plus récentes par défaut), tableau (montant, revenus nets par an et durée au moment de
// l'enregistrement, date). Pour chacune : « Ouvrir » (écran Simuler rempli,
// /simulation?simulation=<id>, recalculé) et le menu ⋯ : Dupliquer, Renommer, Investir dans
// <SCPI> (/investir/<id>, C1), Supprimer (après confirmation). Sans simulation : état vide
// en trois étapes, sans recherche, tri ni tableau.
// Maquette A (choisie par le BA) : bandeau avec « Retour à la simulation », fil
// « Simulation › Mes simulations », nombre de simulations et date de la dernière ; tableau
// dans une carte titrée, photo du Catalogue de la première SCPI devant chaque nom, revenus
// nets et durée en pastilles de couleur.
import { useEffect, useState } from 'react';
import { deconnecter } from '../auth.js';
import { photoScpi } from '../catalogue/photos.js';
import { LienInterne } from '../MiseEnPage.jsx';
import { avecRetour } from '../navigation/retour.js';
import BandeauPage from '../navigation/BandeauPage.jsx';
import Confirmation from '../navigation/Confirmation.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { lireSimulables } from '../simulation/api.js';
import { formaterEuros, formaterMontantCalcule } from '../utils/format.js';
import { pluriel } from '../utils/pluriel.js';
import { API_SIMULATIONS } from './api.js';
import EtatVide from './EtatVide.jsx';
import Fenetre from './Fenetre.jsx';
import {
  filtrer,
  formaterJour,
  libelleAns,
  LISTE_INDISPONIBLE,
  NOM_MAX,
  scpisDe,
  TRIS,
  trier,
} from './regles.js';
import '../catalogue/recherche.css';
import '../fiche/fiche.css';
import './mes-simulations.css';

export const MENTION =
  'Les revenus nets affichés sont ceux calculés au moment de l’enregistrement. À l’ouverture, la simulation est recalculée avec le dernier taux de distribution connu et vos informations fiscales actuelles.';

// « Retour à mes simulations » sur les écrans ouverts d'ici (navigation/retour.js)
const ouvrir = (simulation) =>
  avecRetour(`/simulation?simulation=${simulation.id}`, '/simulations');
const NOUVELLE = avecRetour('/simulation?nouvelle', '/simulations');

function naviguer(url) {
  window.location.assign(url);
}

function Outils({ recherche, chercher, tri, trierPar }) {
  return (
    <div className="mes-simulations__outils">
      <div className="recherche-scpi" role="search">
        <svg className="recherche-scpi__icone" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5" />
        </svg>
        <input
          type="search"
          className="recherche-scpi__champ"
          placeholder="Rechercher une simulation ou une SCPI"
          aria-label="Rechercher une simulation ou une SCPI"
          value={recherche}
          onChange={(e) => chercher(e.target.value)}
        />
      </div>
      <div className="champ mes-simulations__tri">
        <label htmlFor="tri-simulations" className="sr-only">
          Trier
        </label>
        <select id="tri-simulations" value={tri} onChange={(e) => trierPar(e.target.value)}>
          {TRIS.map((t) => (
            <option key={t.code} value={t.code}>
              {`Trier : ${t.libelle.toLocaleLowerCase('fr')}`}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function MenuActions({ simulation, scpis, choisir }) {
  const [ouvert, setOuvert] = useState(false);
  const fermerPuis = (action) => () => {
    setOuvert(false);
    choisir(action, simulation);
  };
  return (
    <div className="menu-simulation">
      <button
        type="button"
        className="menu-simulation__bouton"
        aria-label={`Plus d’actions pour « ${simulation.nom} » : dupliquer, renommer, investir, supprimer`}
        aria-expanded={ouvert}
        onClick={() => setOuvert(!ouvert)}
        onKeyDown={(e) => e.key === 'Escape' && setOuvert(false)}
      >
        ⋯
      </button>
      {ouvert && (
        <ul className="menu-simulation__liste">
          <li>
            <button type="button" onClick={fermerPuis('dupliquer')}>
              Dupliquer
            </button>
          </li>
          <li>
            <button type="button" onClick={fermerPuis('renommer')}>
              Renommer
            </button>
          </li>
          {scpis.map((s) => (
            <li key={s.id}>
              <LienInterne
                to={avecRetour(`/investir/${s.id}`, '/simulations')}
              >{`Investir dans ${s.nom}`}</LienInterne>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="menu-simulation__supprimer"
              onClick={fermerPuis('supprimer')}
            >
              Supprimer
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

// Photo du Catalogue de la première SCPI (illustration) ; sans SCPI connue : emplacement vide
function Photo({ scpi }) {
  if (!scpi) return <span className="mes-simulations__photo mes-simulations__photo--vide" />;
  return (
    <img
      className="mes-simulations__photo"
      src={photoScpi(scpi.id, scpi.nom)}
      alt=""
      loading="lazy"
    />
  );
}

function Ligne({ simulation, noms, choisir }) {
  const scpis = scpisDe(simulation, noms);
  return (
    <tr>
      <td>
        <div className="mes-simulations__simulation">
          <Photo scpi={scpis[0]} />
          <div>
            <LienInterne to={ouvrir(simulation)} className="mes-simulations__nom">
              {simulation.nom}
            </LienInterne>
            <div className="mes-simulations__detail">
              <span>{scpis.map((s) => s.nom).join(', ')}</span>
              {simulation.note && (
                <em className="mes-simulations__note">{`${scpis.length ? ' · ' : ''}${simulation.note}`}</em>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className="mes-simulations__nombre">{formaterEuros(simulation.montant)}</td>
      <td className="mes-simulations__nombre">
        <span className="mes-simulations__pastille mes-simulations__revenus">
          {formaterMontantCalcule(simulation.revenusNetsAn)} / an
        </span>
      </td>
      <td>
        <span className="mes-simulations__pastille mes-simulations__duree">
          {libelleAns(simulation.duree)}
        </span>
      </td>
      <td className="mes-simulations__date">{formaterJour(simulation.creeLe)}</td>
      <td className="mes-simulations__actions">
        <LienInterne to={ouvrir(simulation)} className="compte__bouton compte__bouton--secondaire">
          Ouvrir
        </LienInterne>
        <MenuActions simulation={simulation} scpis={scpis} choisir={choisir} />
      </td>
    </tr>
  );
}

function Tableau({ simulations, noms, choisir }) {
  return (
    <section
      className="fiche__carte-blanche mes-simulations__carte"
      aria-labelledby="titre-simulations"
    >
      <div className="mes-simulations__entete">
        <h2 id="titre-simulations" className="mes-simulations__titre">
          <span className="mes-simulations__titre-icone" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M6 3h12v18l-6-4-6 4z" />
            </svg>
          </span>
          Simulations enregistrées
        </h2>
        <p>Cliquez sur un nom pour rouvrir la simulation</p>
      </div>
      <div className="mes-simulations__defilement">
        <table className="mes-simulations__tableau">
          <thead>
            <tr>
              <th scope="col">Simulation</th>
              <th scope="col" className="mes-simulations__nombre">
                Montant
              </th>
              <th scope="col" className="mes-simulations__nombre">
                Revenus nets
              </th>
              <th scope="col">Durée</th>
              <th scope="col">Enregistrée le</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {simulations.map((s) => (
              <Ligne key={s.id} simulation={s} noms={noms} choisir={choisir} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Renommer({ simulation, renommer, fermer }) {
  const [nom, setNom] = useState(simulation.nom);
  const [erreur, setErreur] = useState('');
  async function valider(evenement) {
    evenement.preventDefault();
    try {
      await renommer(simulation.id, nom.trim());
      fermer();
    } catch (err) {
      setErreur(err.message);
    }
  }
  return (
    <Fenetre titre="Renommer la simulation" fermer={fermer}>
      <form className="fenetre-simulation__formulaire" onSubmit={valider}>
        <div className="champ">
          <label htmlFor="nouveau-nom">Nom de la simulation</label>
          <input
            id="nouveau-nom"
            type="text"
            value={nom}
            maxLength={NOM_MAX}
            onChange={(e) => setNom(e.target.value)}
          />
        </div>
        {erreur && (
          <p className="compte__alerte" role="alert">
            {erreur}
          </p>
        )}
        <div className="confirmation__actions">
          <button type="button" className="confirmation__bouton" onClick={fermer}>
            Annuler
          </button>
          <button
            type="submit"
            className="confirmation__bouton confirmation__bouton--principal"
            disabled={nom.trim() === ''}
          >
            Renommer
          </button>
        </div>
      </form>
    </Fenetre>
  );
}

// Liste chargée avec les noms des SCPI (pour la recherche et le tableau)
function useListe(api, lireScpis, allerA) {
  const [liste, setListe] = useState(null);
  const [noms, setNoms] = useState(new Map());
  const [alerte, setAlerte] = useState('');
  useEffect(() => {
    let actif = true;
    api
      .lister()
      .then((simulations) => actif && setListe(simulations))
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) allerA('/connexion');
        else setAlerte(LISTE_INDISPONIBLE);
      });
    lireScpis()
      .then((scpis) => actif && setNoms(new Map(scpis.map((s) => [s.id, s.nom]))))
      .catch(() => {});
    return () => {
      actif = false;
    };
  }, [api, lireScpis, allerA]);
  return { liste, setListe, noms, alerte, setAlerte };
}

function Liste({ affichees, noms, choisir }) {
  return affichees.length ? (
    <Tableau simulations={affichees} noms={noms} choisir={choisir} />
  ) : (
    <p className="compte__texte">Aucune simulation ne correspond à votre recherche.</p>
  );
}

// Bandeau commun, maquette A : « Retour à la simulation », fil « Simulation › Mes
// simulations », pastilles (nombre, date de la dernière) et « + Nouvelle simulation » ; à
// l'état vide, une phrase à la place des pastilles
function Bandeau({ liste }) {
  const vide = liste?.length === 0;
  const nombre = liste?.length > 0;
  const derniere = nombre
    ? liste.reduce((a, b) => (b.creeLe.localeCompare(a.creeLe) > 0 ? b : a))
    : null;
  return (
    <BandeauPage
      retour={{ to: '/simulation', libelle: 'Retour à la simulation' }}
      surtitre="Simulation › Mes simulations"
      titre="Mes simulations"
      soustitre={vide ? 'Aucune simulation enregistrée pour l’instant.' : undefined}
      pastilles={
        nombre
          ? [
              {
                libelle: pluriel(
                  liste.length,
                  'simulation enregistrée',
                  'simulations enregistrées',
                ),
              },
              { libelle: `Dernière le ${formaterJour(derniere.creeLe)}` },
            ]
          : []
      }
      actions={
        nombre && (
          <LienInterne to={NOUVELLE} className="fiche__bouton fiche__bouton--principal">
            + Nouvelle simulation
          </LienInterne>
        )
      }
    />
  );
}

export default function MesSimulations({
  api = API_SIMULATIONS,
  lireScpis = lireSimulables,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
}) {
  const { liste, setListe, noms, alerte, setAlerte } = useListe(api, lireScpis, allerA);
  const [action, setAction] = useState(null); // { code: 'renommer' | 'supprimer', simulation }
  const [message, setMessage] = useState('');
  const [recherche, setRecherche] = useState('');
  const [tri, setTri] = useState(TRIS[0].code);

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  async function executer(travail, texte) {
    setAlerte('');
    try {
      await travail();
      setMessage(texte);
    } catch (err) {
      setAlerte(err.message);
    }
  }

  function choisir(code, simulation) {
    setMessage('');
    if (code !== 'dupliquer') {
      setAction({ code, simulation });
      return;
    }
    executer(async () => {
      const copie = await api.dupliquer(simulation.id);
      setListe((l) => [copie, ...l]);
    }, `Simulation « ${simulation.nom} » dupliquée`);
  }

  async function renommer(id, nom) {
    const renommee = await api.renommer(id, nom);
    setListe((l) => l.map((s) => (s.id === id ? renommee : s)));
    setMessage(`Simulation renommée « ${renommee.nom} »`);
  }

  function supprimer(simulation) {
    setAction(null);
    executer(async () => {
      await api.supprimer(simulation.id);
      setListe((l) => l.filter((s) => s.id !== simulation.id));
    }, `Simulation « ${simulation.nom} » supprimée`);
  }

  const vide = liste?.length === 0;
  const affichees = liste?.length > 0 ? trier(filtrer(liste, recherche, noms), tri) : [];

  return (
    <PageApplication
      actif="simulation"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      bandeau={<Bandeau liste={liste} />}
      entete={
        // Recherche et tri figés sous le bandeau
        liste?.length > 0 && (
          <Outils recherche={recherche} chercher={setRecherche} tri={tri} trierPar={setTri} />
        )
      }
    >
      {alerte && (
        <p className="compte__alerte" role="alert">
          {alerte}
        </p>
      )}
      {message && (
        <p className="mes-simulations__message" role="status">
          {message}
        </p>
      )}
      {!liste && !alerte && <p className="compte__texte">Chargement…</p>}
      {vide && <EtatVide />}
      {liste?.length > 0 && <Liste affichees={affichees} noms={noms} choisir={choisir} />}
      {liste?.length > 0 && <p className="mes-simulations__mention">{MENTION}</p>}
      {action?.code === 'renommer' && (
        <Renommer
          simulation={action.simulation}
          renommer={renommer}
          fermer={() => setAction(null)}
        />
      )}
      {action?.code === 'supprimer' && (
        <Confirmation
          titre="Supprimer la simulation"
          message={`La simulation « ${action.simulation.nom} » sera définitivement supprimée.`}
          libelleOui="Supprimer"
          libelleNon="Annuler"
          onOui={() => supprimer(action.simulation)}
          onNon={() => setAction(null)}
        />
      )}
    </PageApplication>
  );
}
