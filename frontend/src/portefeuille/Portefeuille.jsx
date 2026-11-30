// Écran « Mon portefeuille » (/portefeuille, C1), epic SCPI-247 « Suivre son portefeuille ».
// US-20 (SCPI-267), maquette validée par le BA : bandeau bleu de la Fiche en tête de page
// (titre, nombre de SCPI et de dossiers, « Investir dans une SCPI »), puis le bloc
// « Mes investissements », chargé à l'ouverture de l'écran. Les autres blocs de l'epic
// (indicateurs, versements programmés, répartitions, revenus) viendront s'ajouter ici.
// US-24 (SCPI-271), maquette validée par le BA « comme le Catalogue » : bouton « Filtres »
// au-dessus de la liste, panneau ouvert sur la droite, filtres actifs en pastilles ; ils
// s'appliquent à tout l'écran (bandeau et liste), sans nouvel appel au backend.
import { useEffect, useMemo, useRef, useState } from 'react';
import { deconnecter } from '../auth.js';
import { LienInterne } from '../MiseEnPage.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { listerInvestissements } from './api.js';
import { BoutonFiltres, FiltresActifs, PanneauFiltres } from './Filtres.jsx';
import {
  FILTRES_VIDES,
  filtrer,
  memoriserFiltres,
  nombreFiltresActifs,
  options,
  relireFiltres,
} from './filtres.js';
import { nombreDossiers, nombreScpis } from './investissements.js';
import MesInvestissements from './MesInvestissements.jsx';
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
          <LienInterne to="/catalogue" className="fiche__bouton fiche__bouton--principal">
            Investir dans une SCPI
          </LienInterne>
        </div>
      </div>
    </header>
  );
}

export default function Portefeuille({
  lister = listerInvestissements,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
}) {
  const [etat, setEtat] = useState({ scpis: null, erreur: '' });
  // Filtres gardés tant que l'investisseur ne quitte pas l'application (comme le Catalogue)
  const [filtres, setFiltres] = useState(relireFiltres);
  const [ouvert, setOuvert] = useState(false);
  const boutonFiltres = useRef(null);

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
          <MesInvestissements
            scpis={affichees}
            toutes={scpis}
            filtre={actifs > 0}
            onReinitialiser={() => changerFiltres(FILTRES_VIDES)}
          />
        </div>
      )}
    </PageApplication>
  );
}
