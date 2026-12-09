// Écran « Mon portefeuille » (/portefeuille, C1), epic SCPI-247 « Suivre son portefeuille ».
// US-20 (SCPI-267), maquette validée par le BA : bandeau bleu de la Fiche en tête de page
// (titre, nombre de SCPI et de dossiers, « Investir dans une SCPI »), puis le bloc
// « Mes investissements », chargé à l'ouverture de l'écran. Les autres blocs de l'epic
// (indicateurs, versements programmés, répartitions, revenus) viendront s'ajouter ici.
// US-24 (SCPI-271), maquette validée par le BA « comme le Catalogue » : bouton « Filtres »
// au-dessus de la liste, panneau ouvert sur la droite, filtres actifs en pastilles ; ils
// s'appliquent à tout l'écran (bandeau et liste), sans nouvel appel au backend.
// US-23 (SCPI-270), maquette 2 validée par le BA : bloc « Mes revenus » sous la liste,
// calculé sur les SCPI et dossiers retenus par les filtres et sur leur période d'affichage
// des revenus ; le net vient de l'estimation fiscale (POST /estimation-fiscale), redemandée
// quand les SCPI retenues changent. Sans réponse, le net n'est pas affiché.
// US-22 (SCPI-269) : bloc « Ma répartition » (pays en camembert, secteurs en anneau) entre la
// liste et « Mes revenus », sur les SCPI et dossiers retenus par les filtres (choix du BA).
// US-19 (SCPI-272) : bloc « Mes indicateurs » (investi, revenus mensuels, revenus versés) sous
// le bandeau, avant la liste, sur les SCPI et dossiers retenus par les filtres (choix du BA).
// US-21 (SCPI-268) : bloc « Mes versements programmés » sous « Mes investissements » (choix
// du BA), chargé à part (GET /portefeuille/versements), caché sans versement ; les filtres
// ne s'y appliquent pas (ils portent sur les dossiers). Lien « Programmer un versement »
// (C1) dans le bandeau, toujours visible.
// US-18 (SCPI-266) : bloc « Revenus reçus » sous « Mes versements programmés » : revenus
// réellement versés par les SCPI, chargés à part (GET /portefeuille/revenus), cachés sans
// revenu ; les filtres ne s'y appliquent pas. Décision du référent (09/12/2026) : le « versé »
// de US-19 et US-23 vient de ces revenus reçus (ceux des dossiers retenus par les filtres) ;
// l'acquis et le net restent des estimations, libellées « estimé ».
import { useEffect, useMemo, useRef, useState } from 'react';
import { deconnecter } from '../auth.js';
import { LienInterne } from '../MiseEnPage.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import {
  lireRevenusRecus,
  listerInvestissements,
  listerVersementsProgrammes,
  partNette,
} from './api.js';
import { BoutonFiltres, FiltresActifs, PanneauFiltres } from './Filtres.jsx';
import {
  FILTRES_VIDES,
  filtrer,
  memoriserFiltres,
  nombreFiltresActifs,
  jourParis,
  options,
  relireFiltres,
} from './filtres.js';
import { nombreDossiers, nombreScpis } from './investissements.js';
import MaRepartition from './MaRepartition.jsx';
import MesIndicateurs from './MesIndicateurs.jsx';
import MesInvestissements from './MesInvestissements.jsx';
import MesRevenus from './MesRevenus.jsx';
import MesRevenusRecus from './MesRevenusRecus.jsx';
import MesVersements from './MesVersements.jsx';
import { lignesEstimation, versementsRetenus } from './revenus.js';
import { ERREUR_REVENUS_RECUS } from './revenus-recus.js';
import { ERREUR_VERSEMENTS } from './versements-programmes.js';
import '../fiche/fiche.css';
import './portefeuille.css';

export const ERREUR_CHARGEMENT =
  'Vos investissements ne peuvent pas être affichés pour le moment. Réessayez dans quelques instants.';

function naviguer(url) {
  window.location.assign(url);
}

// Bandeau bleu (classes de la Fiche) ; pastilles une fois les investissements chargés
function Bandeau({ scpis, filtre = false }) {
  const dossiers = scpis?.reduce((total, s) => total + s.nombreDossiers, 0) ?? 0;
  return (
    <header className="fiche__bandeau portefeuille__bandeau">
      <svg className="fiche__cercles" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
        <circle cx="200" cy="200" r="190" />
        <circle cx="200" cy="200" r="140" />
        <circle cx="200" cy="200" r="90" />
      </svg>
      <div className="fiche__identite">
        <div className="fiche__nom">
          <h1 id="titre-page" className="fiche__titre">
            Mon portefeuille
          </h1>
          {scpis && (scpis.length > 0 || filtre) && (
            <ul className="fiche__pastilles" aria-label="Résumé">
              <li>{nombreScpis(scpis.length)}</li>
              <li>{nombreDossiers(dossiers)}</li>
            </ul>
          )}
        </div>
        <div className="fiche__actions">
          <LienInterne to="/catalogue" className="fiche__bouton">
            Investir dans une SCPI
          </LienInterne>
          <LienInterne to="/versements/nouveau" className="fiche__bouton">
            Programmer un versement
          </LienInterne>
        </div>
      </div>
    </header>
  );
}

// US-23 : part nette des revenus des SCPI affichées (estimation fiscale) ; null tant qu'elle
// n'est pas connue ou si l'estimation échoue (le net n'est alors pas affiché)
function usePartNette(scpis, estimerNet) {
  const lignes = JSON.stringify(scpis ? lignesEstimation(scpis) : []);
  const [part, setPart] = useState({ lignes: null, valeur: null });
  useEffect(() => {
    let actif = true;
    estimerNet(JSON.parse(lignes))
      .then((valeur) => actif && setPart({ lignes, valeur }))
      .catch(() => actif && setPart({ lignes, valeur: null }));
    return () => {
      actif = false;
    };
  }, [lignes, estimerNet]);
  // Une estimation faite pour d'autres SCPI (filtres changés) n'est pas affichée
  return part.lignes === lignes ? part.valeur : null;
}

// US-21 : versements programmés ; { versements: null, erreur: '' } pendant le chargement.
// Une session expirée est déjà traitée par le chargement des investissements.
function useVersements(listerVersements) {
  const [etat, setEtat] = useState({ versements: null, erreur: '' });
  useEffect(() => {
    let actif = true;
    listerVersements()
      .then(({ versements }) => actif && setEtat({ versements, erreur: '' }))
      .catch((err) => {
        if (actif && err.status !== 401) setEtat({ versements: null, erreur: ERREUR_VERSEMENTS });
      });
    return () => {
      actif = false;
    };
  }, [listerVersements]);
  return etat;
}

// US-18 : revenus reçus ; { revenus: null, total: 0, erreur: '' } pendant le chargement.
// Une session expirée est déjà traitée par le chargement des investissements.
function useRevenusRecus(listerRevenus) {
  const [etat, setEtat] = useState({ revenus: null, total: 0, erreur: '' });
  useEffect(() => {
    let actif = true;
    listerRevenus()
      .then(({ revenus, total }) => actif && setEtat({ revenus, total, erreur: '' }))
      .catch((err) => {
        if (actif && err.status !== 401) {
          setEtat({ revenus: null, total: 0, erreur: ERREUR_REVENUS_RECUS });
        }
      });
    return () => {
      actif = false;
    };
  }, [listerRevenus]);
  return etat;
}

export default function Portefeuille({
  lister = listerInvestissements,
  listerVersements = listerVersementsProgrammes,
  listerRevenus = lireRevenusRecus,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
  estimerNet = partNette,
  aujourdHui: jourFixe,
  chargerMonde,
}) {
  const [etat, setEtat] = useState({ scpis: null, erreur: '' });
  // Filtres gardés tant que l'investisseur ne quitte pas l'application (comme le Catalogue)
  const [filtres, setFiltres] = useState(relireFiltres);
  const [ouvert, setOuvert] = useState(false);
  const boutonFiltres = useRef(null);
  // Jour de l'ouverture de l'écran (heure de Paris) : mois terminés des revenus (US-23)
  const [aujourdHui] = useState(() => jourFixe ?? jourParis(new Date()));
  const programmes = useVersements(listerVersements);
  const recus = useRevenusRecus(listerRevenus);

  useEffect(() => {
    let actif = true;
    lister()
      .then(({ scpis }) => actif && setEtat({ scpis, erreur: '' }))
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) allerA('/connexion');
        else setEtat({ scpis: null, erreur: ERREUR_CHARGEMENT });
      });
    return () => {
      actif = false;
    };
  }, [lister, allerA]);

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  function changerFiltres(nouveaux) {
    setFiltres(nouveaux);
    memoriserFiltres(nouveaux);
  }

  function fermerFiltres() {
    setOuvert(false);
    boutonFiltres.current?.focus();
  }

  const { scpis, erreur } = etat;
  const actifs = nombreFiltresActifs(filtres);
  const choix = useMemo(() => options(scpis ?? []), [scpis]);
  // Sans filtre actif : chiffres du backend tels quels
  const affichees = useMemo(
    () => (scpis && actifs > 0 ? filtrer(scpis, filtres) : scpis),
    [scpis, filtres, actifs],
  );
  // Filtres seulement s'il y a des dossiers à filtrer
  const avecFiltres = scpis && scpis.length > 0;
  const total = affichees?.reduce((n, s) => n + s.nombreDossiers, 0) ?? 0;
  const part = usePartNette(affichees, estimerNet);
  // Revenus reçus des dossiers affichés (versé de US-19 et US-23) ; null s'ils sont inconnus
  const versements = useMemo(
    () => versementsRetenus(recus.revenus, affichees ?? []),
    [recus.revenus, affichees],
  );
  return (
    <PageApplication
      titre="Mon portefeuille"
      actif="portefeuille"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      bandeau={<Bandeau scpis={affichees} filtre={actifs > 0} />}
    >
      {erreur && (
        <p className="compte__alerte" role="alert">
          {erreur}
        </p>
      )}
      {!scpis && !erreur && <p className="compte__texte">Chargement…</p>}
      {scpis && (
        <div className="portefeuille">
          {avecFiltres && (
            <>
              <div className="portefeuille__outils">
                <BoutonFiltres
                  refBouton={boutonFiltres}
                  actifs={actifs}
                  ouvert={ouvert}
                  onClick={() => setOuvert(true)}
                />
              </div>
              <FiltresActifs filtres={filtres} options={choix} onChange={changerFiltres} />
            </>
          )}
          {avecFiltres && ouvert && (
            <PanneauFiltres
              filtres={filtres}
              options={choix}
              nombreDossiers={total}
              onChange={changerFiltres}
              onFermer={fermerFiltres}
            />
          )}
          {affichees.length > 0 && (
            <MesIndicateurs scpis={affichees} versements={versements} aujourdHui={aujourdHui} />
          )}
          <MesInvestissements
            scpis={affichees}
            toutes={scpis}
            filtre={actifs > 0}
            onReinitialiser={() => changerFiltres(FILTRES_VIDES)}
          />
          {programmes.erreur && (
            <p className="compte__alerte" role="alert">
              {programmes.erreur}
            </p>
          )}
          {programmes.versements?.length > 0 && (
            <MesVersements versements={programmes.versements} />
          )}
          {recus.erreur && (
            <p className="compte__alerte" role="alert">
              {recus.erreur}
            </p>
          )}
          {recus.revenus?.length > 0 && (
            <MesRevenusRecus revenus={recus.revenus} total={recus.total} />
          )}
          {affichees.length > 0 && <MaRepartition scpis={affichees} chargerMonde={chargerMonde} />}
          {affichees.length > 0 && (
            <MesRevenus
              scpis={affichees}
              versements={versements}
              aujourdHui={aujourdHui}
              periode={filtres.periodeRevenus}
              partNette={part}
            />
          )}
        </div>
      )}
    </PageApplication>
  );
}
