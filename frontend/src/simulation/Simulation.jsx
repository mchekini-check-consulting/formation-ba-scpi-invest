// Simulation (US-08, SCPI-257) : une ou plusieurs lignes « SCPI, nombre de parts, type
// d'investissement, durée de placement » (une durée par ligne, décision BA US-09), et le
// résultat, sous la saisie, recalculé à chaque modification (règles dans calculs.js). Lignes pré-remplies par l'adresse
// (/simulation?scpi=3:10,7:5, convention C1), lue seulement à l'ouverture. Rien n'est
// enregistré.
// US-09 (SCPI-258) : revenus « Bruts » et « Après fiscalité » (impôt calculé par le
// backend, règles US-07) et trois graphiques (barres, pays, secteurs).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { deconnecter } from '../auth.js';
import { photoScpi } from '../catalogue/photos.js';
import { chargerMonde as chargerMondeParDefaut } from '../fiche/carte.js';
import { formaterPart } from '../fiche/donnees.js';
import Icone from '../fiche/Icone.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { lireRetour } from '../navigation/retour.js';
import { absent, formaterEuros, formaterTaux, NON_COMMUNIQUE } from '../utils/format.js';
import ListeAvecRecherche from '../utils/ListeAvecRecherche.jsx';
import { pluriel } from '../utils/pluriel.js';
import { estimerFiscalite, lireSimulables } from './api.js';
import {
  DUREE_MAX,
  DUREE_MIN,
  NUE_PROPRIETE,
  PARTS_MAX,
  PLEINE_PROPRIETE,
  RAISONS_EXCLUSION,
  USUFRUIT,
  apresFiscalite,
  calculerLigne,
  calculerSimulation,
  changerDemembrement,
  changerType,
  horizon,
  lignesAEstimer,
  lignesExclues,
  lireLignes,
  nouvelleLigne,
  periodes,
  revenusParAnnee,
  tauxParLigne,
  typesProposes,
} from './calculs.js';
import BarreResume from './BarreResume.jsx';
import { Barres, Carte, Disque, Legende } from './Graphiques.jsx';
import { repartition, revenusParScpi } from './repartitions.js';
import MaFiscalite from './MaFiscalite.jsx';
import { garderSimulation, lireSimulationEnCours } from './memoire.js';
import { API_SIMULATIONS } from '../mes-simulations/api.js';
import EnregistrerSimulation from '../mes-simulations/EnregistrerSimulation.jsx';
import { EnteteSimulation, MessageEnregistrement } from '../mes-simulations/EnteteSimulation.jsx';
import { lignesAEnregistrer, nomPropose } from '../mes-simulations/regles.js';
import { useSimulationEnregistree } from '../mes-simulations/useSimulationEnregistree.js';
import Resultat, { MENTION } from './Resultat.jsx';
import './simulation.css';

// Textes du bloc Résultat, repris par les tests de la page
export { MESSAGE_AVEC_INFORMATIONS, MESSAGE_SANS_INFORMATIONS } from './MaFiscalite.jsx';
export { MENTION } from './Resultat.jsx';

// Délai avant de demander l'impôt au backend après une modification (saisie en cours)
const ATTENTE_ESTIMATION = 300;

const DUREES = Array.from({ length: DUREE_MAX - DUREE_MIN + 1 }, (_, i) => DUREE_MIN + i);
const ans = (n) => pluriel(n, 'an');

const parts = (n) => pluriel(n, 'part');

const ENTIER = new Intl.NumberFormat('fr-FR');

const idLigne = (cle) => `simulation-ligne-${cle}`;

// « Corriger » (encadré du Résultat) : remonte jusqu'à la ligne et place le curseur dans le
// champ à revoir (nombre de parts, ou SCPI si son prix ou son taux manque)
function allerALigne({ cle, raison }) {
  const id = idLigne(cle);
  document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  const champ = raison === RAISONS_EXCLUSION.nonCommunique ? 'scpi' : 'parts';
  document.getElementById(`${id}-${champ}`)?.focus({ preventScroll: true });
}

// Décote = réduction par rapport au prix en pleine propriété : celle du référentiel en
// nue-propriété, son complément en usufruit
const decotePour = (type, decote) => (type === USUFRUIT ? 100 - decote : decote);

// Repères de la SCPI choisie, pour savoir combien mettre : prix de part, dernier taux de
// distribution connu (demande BA), minimum à investir
// (et le nombre de parts qui l'atteint : une part ne se divise pas), délai de jouissance
// retenu par la simulation (absent du référentiel : 0 mois, règle 6) ; en démembrement,
// la part du prix payée pour la durée choisie
// Maquette BA : pastilles colorées aux libellés courts (Prix de la part, Taux, Minimum, Délai)
function Reperes({ scpi, ligne }) {
  const choisie =
    ligne.type === PLEINE_PROPRIETE
      ? undefined
      : scpi.decotes?.find((d) => d.duree === ligne.dureeDemembrement);
  const minimum = absent(scpi.minimum)
    ? NON_COMMUNIQUE
    : formaterEuros(scpi.minimum) +
      (absent(scpi.prixPart) || scpi.prixPart <= 0
        ? ''
        : ` (soit ${parts(Math.max(1, Math.ceil(scpi.minimum / scpi.prixPart - 1e-9)))})`);
  return (
    <dl className="simulation__reperes">
      <div>
        <dt>Prix de la part</dt>
        <dd>{formaterEuros(scpi.prixPart)}</dd>
      </div>
      <div>
        <dt>Taux</dt>
        <dd>{formaterTaux(scpi.tauxDistribution)}</dd>
      </div>
      <div>
        <dt>Minimum</dt>
        <dd>{minimum}</dd>
      </div>
      {/* Nue-propriété : pas de revenu avant la fin du démembrement, le délai ne joue pas */}
      {ligne.type !== NUE_PROPRIETE && (
        <div>
          <dt>Délai</dt>
          <dd>
            {absent(scpi.delaiJouissance)
              ? '0 mois (non communiqué)'
              : `${scpi.delaiJouissance} mois`}
          </dd>
        </div>
      )}
      {choisie && (
        <div>
          <dt>Vous payez</dt>
          <dd>{formaterTaux(100 - decotePour(ligne.type, choisie.decote))} du prix de la part</dd>
        </div>
      )}
    </dl>
  );
}

// Message sous une ligne, selon son résultat. Sous le minimum (retours utilisateurs) : la
// valeur, le minimum, la conséquence et un bouton qui passe au nombre de parts suffisant
function Messages({ resultat, type, changerParts }) {
  switch (resultat.etat) {
    case 'sousMinimum':
      return (
        <div className="simulation__exclusion">
          <p className="simulation__avertissement" role="status">
            Montant de {formaterEuros(resultat.valeur)} en dessous du minimum de souscription (
            {formaterEuros(resultat.minimum)}) : cette SCPI n’est pas prise en compte dans le
            résultat.
          </p>
          {resultat.partsMinimum <= PARTS_MAX && (
            <button
              type="button"
              className="simulation__corriger"
              onClick={() => changerParts(String(resultat.partsMinimum))}
            >
              Passer à {parts(resultat.partsMinimum)}
            </button>
          )}
        </div>
      );
    case 'partsInvalides':
      return (
        <p className="simulation__avertissement" role="status">
          Saisissez un nombre entier de parts, au moins 1
        </p>
      );
    case 'partsTropNombreuses':
      return (
        <output className="simulation__avertissement">
          Saisissez au plus {ENTIER.format(resultat.maximum)} parts
        </output>
      );
    case 'nonCommunique':
      return (
        <p className="simulation__avertissement" role="status">
          Prix de part ou taux de distribution non communiqué : ligne non prise en compte
        </p>
      );
    case 'ok':
      return (
        <>
          <ul className="simulation__infos">
            <li>Montant : {formaterEuros(resultat.montant)}</li>
            {type === NUE_PROPRIETE ? (
              <li className="simulation__sans-revenu">
                Aucun revenu pendant {ans(resultat.demembrement)}
              </li>
            ) : (
              <li>Premiers revenus dans {resultat.delai} mois</li>
            )}
            {type === USUFRUIT && <li>Revenus pendant {ans(resultat.demembrement)} seulement</li>}
          </ul>
        </>
      );
    default:
      return null;
  }
}

// Nombre de parts : saisie libre (chiffres seulement) ou flèches pour ajouter / retirer une
// part (décision BA). Vide par défaut ; la flèche du bas s'arrête à 1.
// AN-35 : au plus PARTS_MAX parts ; au-delà, champ signalé invalide et message sous la ligne,
// la flèche du haut s'arrête au plafond.
function ChampParts({ id, actif, parts, changer, invalide }) {
  const nombre = Number(parts) || 0;
  const plus = () => String(Math.min(PARTS_MAX, nombre + 1));
  return (
    <div className="simulation__compteur">
      <input
        id={id}
        inputMode="numeric"
        disabled={!actif}
        placeholder="—"
        aria-invalid={invalide || undefined}
        value={actif ? parts : ''}
        onChange={(e) => changer(e.target.value.replace(/\D/g, ''))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            changer(e.key === 'ArrowUp' ? plus() : String(Math.max(1, nombre - 1)));
          }
        }}
      />
      <div className="simulation__fleches">
        <button
          type="button"
          aria-label="Ajouter une part"
          disabled={!actif || nombre >= PARTS_MAX}
          onClick={() => changer(plus())}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Retirer une part"
          disabled={!actif || nombre <= 1}
          onClick={() => changer(String(nombre - 1))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
    </div>
  );
}

// Photo du Catalogue de la SCPI choisie (illustration, ne représente pas ses biens) ;
// sans SCPI : emplacement en pointillés (maquette BA)
function PhotoLigne({ scpi }) {
  if (!scpi) {
    return (
      <span className="simulation__photo simulation__photo--vide" aria-hidden="true">
        <Icone nom="capitalisation" />
      </span>
    );
  }
  return (
    <img className="simulation__photo" src={photoScpi(scpi.id, scpi.nom)} alt="" loading="lazy" />
  );
}

function LigneSimulation({ numero, ligne, scpi, scpis, resultat, changer, retirer, retirable }) {
  const id = idLigne(ligne.cle);
  const types = typesProposes(scpi);
  // SCPI choisie mais non prise en compte : carte en rouge et étiquette (retours utilisateurs)
  const exclue = resultat.etat in RAISONS_EXCLUSION;
  return (
    <li id={id} className={`simulation__ligne${exclue ? ' simulation__ligne--exclue' : ''}`}>
      <PhotoLigne scpi={scpi} />
      <div className="simulation__ligne-contenu">
        {exclue && <p className="simulation__etiquette-exclue">Non prise en compte</p>}
        <div className="simulation__champs">
          <div className="simulation__champ simulation__champ--scpi">
            <label htmlFor={`${id}-scpi`}>
              SCPI<span className="sr-only"> de la ligne {numero}</span>
            </label>
            <ListeAvecRecherche
              id={`${id}-scpi`}
              placeholder="Rechercher une SCPI du catalogue…"
              vide="Aucune SCPI trouvée"
              valeur={ligne.scpi}
              changer={(choisie) =>
                changer({
                  ...ligne,
                  scpi: choisie,
                  type: PLEINE_PROPRIETE,
                  dureeDemembrement: null,
                })
              }
              options={scpis.map((s) => ({ cle: s.id, libelle: s.nom }))}
            />
          </div>
          <div className="simulation__champ simulation__champ--parts">
            <label htmlFor={`${id}-parts`}>Nombre de parts</label>
            <ChampParts
              id={`${id}-parts`}
              actif={Boolean(scpi)}
              parts={ligne.parts}
              invalide={['partsInvalides', 'partsTropNombreuses'].includes(resultat.etat)}
              changer={(valeur) => changer({ ...ligne, parts: valeur })}
            />
          </div>
          <div className="simulation__champ">
            <label htmlFor={`${id}-type`}>Type d’investissement</label>
            <select
              id={`${id}-type`}
              value={ligne.type}
              disabled={!scpi}
              onChange={(e) => changer(changerType(ligne, e.target.value, scpi))}
            >
              {types.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.libelle}
                </option>
              ))}
            </select>
          </div>
          {ligne.type !== PLEINE_PROPRIETE && (
            <div className="simulation__champ">
              <label htmlFor={`${id}-demembrement`}>Durée du démembrement</label>
              <select
                id={`${id}-demembrement`}
                value={ligne.dureeDemembrement}
                onChange={(e) => changer(changerDemembrement(ligne, Number(e.target.value)))}
              >
                {scpi.decotes.map((d) => (
                  <option key={d.duree} value={d.duree}>
                    {`${ans(d.duree)} · décote ${formaterTaux(decotePour(ligne.type, d.decote))}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          {/* Usufruit : pas de durée de placement, c'est celle du démembrement */}
          {ligne.type !== USUFRUIT && (
            <div className="simulation__champ simulation__champ--duree">
              <label htmlFor={`${id}-duree`}>Durée de placement</label>
              <select
                id={`${id}-duree`}
                value={ligne.duree}
                onChange={(e) => changer({ ...ligne, duree: Number(e.target.value) })}
              >
                {DUREES.map((n) => (
                  <option key={n} value={n}>
                    {ans(n)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {retirable && (
            <button
              type="button"
              className="simulation__retirer"
              aria-label={`Retirer la ligne ${numero}`}
              title="Retirer la ligne"
              onClick={retirer}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>
        {scpi && <Reperes scpi={scpi} ligne={ligne} />}
        <Messages
          resultat={resultat}
          type={ligne.type}
          changerParts={(valeur) => changer({ ...ligne, parts: valeur })}
        />
      </div>
    </li>
  );
}

// Règles 10 à 12 : graphiques des lignes prises en compte, présentés comme sur la fiche
// US-02 : carte des pays, camembert des secteurs, légendes en pastilles
function Repartition({
  id,
  titre,
  compte,
  objet,
  repartition: { parts, sansRepartition },
  children,
}) {
  return (
    <section className="fiche__carte-blanche" aria-labelledby={id}>
      <div className="fiche__entete-section">
        <h2 id={id} className="fiche__titre-section">
          {titre}
        </h2>
        {compte && parts.length > 0 && <p>{compte(parts)}</p>}
      </div>
      {parts.length === 0 ? (
        <p className="fiche__vide">Données non disponibles</p>
      ) : (
        <>
          {children}
          <Legende parts={parts} etiquette={titre} />
        </>
      )}
      {sansRepartition.length > 0 && (
        <p className="simulation__note">
          Sans {objet}, non prise{sansRepartition.length > 1 ? 's' : ''} en compte :{' '}
          {sansRepartition.join(', ')}
        </p>
      )}
    </section>
  );
}

function GraphiquesSimulation({ lignes, chargerMonde }) {
  const barres = revenusParScpi(lignes);
  // Recalculées seulement quand les SCPI ou les montants changent (la carte se redessine)
  const cle = JSON.stringify(lignes.map((l) => [l.scpi.id, l.montant]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pays = useMemo(() => repartition(lignes, 'pays'), [cle]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const secteurs = useMemo(() => repartition(lignes, 'secteurs'), [cle]);
  return (
    <div className="simulation__graphiques">
      <section className="fiche__carte-blanche" aria-labelledby="simulation-g-revenus">
        <div className="fiche__entete-section">
          <h2 id="simulation-g-revenus" className="fiche__titre-section">
            Revenus annuels par SCPI
          </h2>
        </div>
        {barres.length === 0 ? (
          <p className="fiche__vide">Aucun revenu en année pleine</p>
        ) : (
          <Barres barres={barres} />
        )}
      </section>
      <div className="fiche__repartitions">
        <Repartition
          id="simulation-g-pays"
          titre="Répartition géographique"
          compte={(parts) => `${parts.filter((p) => p.iso !== null).length} pays`}
          objet="répartition géographique"
          repartition={pays}
        >
          <Carte parts={pays.parts} charger={chargerMonde} />
        </Repartition>
        <Repartition
          id="simulation-g-secteurs"
          titre="Répartition sectorielle"
          objet="répartition sectorielle"
          repartition={secteurs}
        >
          <Disque parts={secteurs.parts} />
        </Repartition>
      </div>
    </div>
  );
}

// Simulation en cours à reprendre en revenant sur l'écran : toujours par le menu (adresse
// sans ?scpi=) ; avec ?scpi= (« Simuler » d'une fiche ou du catalogue), seulement si elle a
// été ouverte avec la même adresse (retour arrière du navigateur) ; null sinon
function reprise(origine) {
  const enCours = lireSimulationEnCours();
  if (!enCours) return null;
  return origine === null || enCours.origine === origine ? enCours : null;
}

function naviguer(url) {
  window.location.assign(url);
}

export default function Simulation({
  lire = lireSimulables,
  estimer = estimerFiscalite,
  chargerMonde = chargerMondeParDefaut,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
  simulations = API_SIMULATIONS,
}) {
  const [parametres] = useSearchParams();
  // Les lignes de l'adresse ne sont lues qu'à l'ouverture ; ?simulation=<id> : simulation
  // enregistrée à rouvrir (écran « Mes simulations »)
  const [selectionInitiale] = useState(() => parametres.get('scpi'));
  const [idOuverte] = useState(() => parametres.get('simulation'));
  // ?retour= : écran ouvert depuis un autre écran que le menu (Fiche, Investir, Comparateur,
  // Mes simulations) : bouton « Retour … » vers cet écran dans le bandeau (navigation/retour.js)
  const [retour] = useState(() => lireRetour(parametres.get('retour')));
  // Simulation en cours reprise (retour sur l'écran), sauf pour rouvrir une simulation
  // enregistrée ou en commencer une nouvelle (?nouvelle, « + Nouvelle simulation »)
  const [enCours] = useState(() =>
    idOuverte || parametres.has('nouvelle') ? null : reprise(selectionInitiale),
  );
  const [scpis, setScpis] = useState(null);
  const [alerte, setAlerte] = useState('');
  const [lignes, setLignes] = useState([]);
  // Taux choisi sans informations fiscales (null : celui du backend, 30 %) ; non enregistré
  const [taux, setTaux] = useState(() => enCours?.taux ?? null);
  // Dernière estimation reçue, et la demande à laquelle elle répond
  const [estimation, setEstimation] = useState(null);
  const [erreurFiscale, setErreurFiscale] = useState(null);

  useEffect(() => {
    let actif = true;
    lire()
      .then((resultat) => {
        if (!actif) return;
        setScpis(resultat);
        // Simulation en cours reprise (retour sur l'écran), sinon lignes de l'adresse ; une
        // simulation enregistrée à rouvrir les remplace ensuite
        setLignes(enCours?.lignes ?? lireLignes(selectionInitiale, resultat));
      })
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) allerA('/connexion');
        else setAlerte(err.message);
      });
    return () => {
      actif = false;
    };
  }, [lire, allerA, selectionInitiale, enCours]);

  const enregistrement = useSimulationEnregistree({
    api: simulations,
    idOuverte,
    ouverteInitiale: enCours?.ouverte,
    scpis,
    setLignes,
  });
  const { ouverte } = enregistrement;
  const [fenetre, setFenetre] = useState(false);
  const boutonEnregistrer = useRef(null);
  // Bloc Résultat, suivi par la barre résumé (affichée tant qu'il n'est pas visible)
  const zoneResultat = useRef(null);

  // Simulation gardée à chaque modification, pour la retrouver en revenant sur l'écran
  useEffect(() => {
    if (scpis) garderSimulation({ origine: selectionInitiale, lignes, taux, ouverte });
  }, [scpis, selectionInitiale, lignes, taux, ouverte]);

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  const parId = new Map((scpis ?? []).map((s) => [s.id, s]));
  const resultats = lignes.map((l) => calculerLigne(l, parId.get(l.scpi) ?? null));
  const total = calculerSimulation(resultats);
  // SCPI choisies mais non prises en compte (encadré du Résultat, barre résumé)
  const exclues = lignesExclues(lignes, resultats, parId);
  // Lignes prises en compte (sans impôt) et leurs périodes de revenus
  const lignesBase = lignes
    .map((l, i) => ({ ligne: l, scpi: parId.get(l.scpi), resultat: resultats[i] }))
    .filter(({ resultat }) => resultat.etat === 'ok')
    .map(({ ligne, scpi, resultat }) => ({
      scpi,
      nom: scpi.nom,
      type: ligne.type,
      demembrement: resultat.demembrement,
      duree: ligne.duree,
      parts: Number(ligne.parts),
      delai: resultat.delai,
      montant: resultat.montant,
      revenuAnnuel: resultat.revenuAnnuel,
    }));
  const periodesBrutes = periodes(lignesBase);
  // Impôt calculé par le backend sur le total des revenus de chaque période, et année par
  // année pour le cumul (changement de TMI, année 1 réduite par le délai de jouissance)
  const demande = {
    lignes: lignesAEstimer(lignes, resultats),
    periodes: periodesBrutes.map((p) => p.revenus),
    annees: revenusParAnnee(lignesBase),
  };
  const cle = JSON.stringify({ demande, taux });

  // Impôt des lignes prises en compte (règle 3 : calcul US-07 du backend), redemandé à
  // chaque modification, un court instant après la dernière
  useEffect(() => {
    if (!scpis) return undefined;
    let actif = true;
    const minuterie = setTimeout(() => {
      const { demande: corps, taux: tauxChoisi } = JSON.parse(cle);
      estimer(corps, tauxChoisi)
        .then((donnees) => {
          if (actif) setEstimation({ cle, donnees });
        })
        .catch((err) => {
          if (!actif) return;
          if (err.status === 401) allerA('/connexion');
          else setErreurFiscale(cle);
        });
    }, ATTENTE_ESTIMATION);
    return () => {
      actif = false;
      clearTimeout(minuterie);
    };
  }, [scpis, cle, estimer, allerA]);

  const aJour = estimation?.cle === cle;
  const donnees = aJour ? estimation.donnees : null;
  const net = donnees ? apresFiscalite(donnees) : null;
  const lesPeriodes = donnees ? periodes(lignesBase, donnees.periodes) : periodesBrutes;
  // Taux d'impôt de chaque ligne (détail par SCPI, graphiques), une fois l'impôt connu
  const tauxLignes = tauxParLigne(lignesBase.length, lesPeriodes, donnees?.periodes);
  const lignesOk = lignesBase.map((l, i) => ({ ...l, tauxImpot: tauxLignes[i] }));

  // Fin de la simulation : la plus longue durée de placement
  const duree = horizon(lignesOk.length ? lignesOk : lignes);
  // Écran d'accueil : une seule ligne, sans SCPI choisie (ni croix, ni « Ajouter »)
  const accueil = lignes.length === 1 && lignes[0].scpi === null;

  // Résultat du moment, gardé avec la simulation enregistrée (liste de « Mes simulations »)
  const resultatEnregistre = {
    montant: total.montant,
    revenusNetsAn: net ? net.annuel : null,
    duree,
  };
  // Pastilles du bandeau : durée de placement (la plus longue) et, sans informations
  // fiscales, le taux d'imposition choisi dans « Ma fiscalité » (dernière estimation reçue)
  const fiscalite = estimation?.donnees;
  const pastilles = [
    ...(duree > 0 ? [{ libelle: `Durée de placement : ${ans(duree)}` }] : []),
    ...(fiscalite && !fiscalite.avecInformations
      ? [
          {
            libelle: `Taux d’imposition estimé : ${formaterPart(taux ?? fiscalite.tauxParDefaut)}`,
          },
        ]
      : []),
  ];

  async function enregistrer(saisie, mode) {
    await enregistrement.enregistrer(
      { ...saisie, lignes: lignesAEnregistrer(lignes), ...resultatEnregistre },
      mode,
    );
    setFenetre(false);
  }

  return (
    <PageApplication
      actif="simulation"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      bandeau={
        <EnteteSimulation
          retour={retour}
          ouverte={ouverte}
          nombre={enregistrement.nombre}
          pastilles={pastilles}
          peutEnregistrer={lignesOk.length > 0}
          ouvrirFenetre={() => setFenetre(true)}
          bouton={boutonEnregistrer}
        />
      }
    >
      {[alerte, enregistrement.alerte].filter(Boolean).map((texte) => (
        <p key={texte} className="compte__alerte" role="alert">
          {texte}
        </p>
      ))}
      {enregistrement.message && <MessageEnregistrement message={enregistrement.message} />}
      {fenetre && (
        <EnregistrerSimulation
          nomPropose={nomPropose(lignesOk, duree)}
          ouverte={ouverte}
          resultat={resultatEnregistre}
          valider={enregistrer}
          fermer={() => setFenetre(false)}
          retour={boutonEnregistrer}
        />
      )}
      {!scpis ? (
        !alerte && <p className="compte__texte">Chargement…</p>
      ) : (
        <div className="simulation__page">
          <div className="simulation">
            <section className="simulation__saisie" aria-labelledby="simulation-lignes">
              <h2 id="simulation-lignes" className="simulation__titre">
                <span
                  className="simulation__titre-icone simulation__titre-icone--violet"
                  aria-hidden="true"
                >
                  <Icone nom="capitalisation" />
                </span>
                Mes SCPI
              </h2>
              <ol className="simulation__lignes">
                {lignes.map((ligne, i) => (
                  <LigneSimulation
                    key={ligne.cle}
                    numero={i + 1}
                    ligne={ligne}
                    scpi={parId.get(ligne.scpi) ?? null}
                    scpis={scpis}
                    resultat={resultats[i]}
                    changer={(nouvelle) => setLignes(lignes.with(i, nouvelle))}
                    retirer={() => setLignes(lignes.filter((l) => l.cle !== ligne.cle))}
                    retirable={!accueil}
                  />
                ))}
              </ol>
              {lignes.some((l) => l.scpi === null) && (
                <p className="simulation__aide simulation__aide--saisie">
                  Le nombre de parts et le type d’investissement se débloquent une fois la SCPI
                  choisie.
                </p>
              )}
              {!accueil && (
                <button
                  type="button"
                  className="simulation__ajouter"
                  onClick={() => setLignes([...lignes, nouvelleLigne()])}
                >
                  + Ajouter une SCPI
                </button>
              )}
            </section>

            <MaFiscalite estimation={estimation?.donnees} taux={taux} choisirTaux={setTaux} />

            <div ref={zoneResultat} className="simulation__zone-resultat">
              <Resultat
                total={total}
                net={net}
                duree={duree}
                periodes={lesPeriodes}
                lignes={lignesOk}
                estimation={estimation?.donnees}
                impotIndisponible={erreurFiscale === cle}
                exclues={exclues}
                corriger={allerALigne}
              />
            </div>
          </div>
          {(total.lignes > 0 || exclues.length > 0) && (
            <BarreResume
              zone={zoneResultat}
              montant={total.montant}
              net={net?.annuel}
              brut={total.annuel}
              impotIndisponible={erreurFiscale === cle}
              exclues={exclues.length}
            />
          )}
          {lignesOk.length > 0 && (
            <GraphiquesSimulation lignes={lignesOk} chargerMonde={chargerMonde} />
          )}
          <p className="simulation__mention">{MENTION}</p>
        </div>
      )}
    </PageApplication>
  );
}
