// Filtres du portefeuille (US-24, SCPI-271), mêmes règles et mêmes éléments que les filtres
// du Catalogue (US-10a, US-10b, US-10c ; catalogue/PanneauFiltres.jsx, catalogue/filtres.css) :
// bouton « Filtres » avec le nombre de filtres actifs, panneau ouvert sur la droite (cases à
// cocher avec leur règle, mode « Au moins un / Tous / Uniquement » pour le pays et le secteur,
// recherche dans les longues listes, curseur min/max), phrase « Votre recherche », pastilles
// des filtres actifs. Chaque changement est appliqué tout de suite à la liste.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CasesACocher, CurseurPlage } from '../catalogue/PanneauFiltres.jsx';
import '../catalogue/filtres.css';
import { pluriel } from '../utils/pluriel.js';
import {
  CHOIX_JOUISSANCE,
  CHOIX_LOCALISATION,
  CHOIX_REVENUS,
  FILTRES_VIDES,
  LISTE_MODES,
  LISTE_STATUTS,
  LISTE_TYPES,
  PERIODES_REVENUS,
  TRANCHES,
  groupesActifs,
  nombreFiltresActifs,
  phraseRecherche,
} from './filtres.js';

const libelles = (liste) => (id) => liste.find((c) => c.id === id)?.libelle ?? String(id);
const ids = (liste) => liste.map((c) => c.id);

// Choix unique : pastilles (la choisie en bleu), comme le cashback du Catalogue
function Boutons({ titre, choix, valeur, onChange }) {
  return (
    <fieldset className="filtres__groupe">
      <legend className="filtres__titre">{titre}</legend>
      <div className="filtres__boutons">
        {choix.map((c) => (
          <button
            key={c.id}
            type="button"
            className="filtres__bouton"
            aria-pressed={valeur === c.id}
            onClick={() => onChange(c.id)}
          >
            {c.libelle}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// Tous les filtres de la story : les revenus d'abord (demande du BA), puis par famille
// (encours et statut, investissement, dates, exposition, montants)
function ContenuFiltres({ filtres, options, onChange }) {
  const changer = (cle) => (valeur) => onChange({ ...filtres, [cle]: valeur });
  const basculer = (cle) => (valeur) =>
    onChange({
      ...filtres,
      [cle]: filtres[cle].includes(valeur)
        ? filtres[cle].filter((v) => v !== valeur)
        : [...filtres[cle], valeur],
    });
  const cases = (cle, titre, valeurs, autres = {}) => (
    <CasesACocher
      titre={titre}
      valeurs={valeurs}
      choisies={filtres[cle]}
      onBasculer={basculer(cle)}
      {...autres}
    />
  );
  const mode = (cle, nom) => ({
    mode: { cle, nom },
    valeurMode: filtres[cle],
    onMode: changer(cle),
    colonnes: true,
  });
  return (
    <>
      {/* Revenus en premier (demande du BA) */}
      <Boutons
        titre="Revenus"
        choix={CHOIX_REVENUS}
        valeur={filtres.revenus}
        onChange={changer('revenus')}
      />
      <fieldset className="filtres__groupe">
        <legend className="filtres__titre">Encours</legend>
        <ul className="filtres__cases">
          <li>
            <label className="filtres__case">
              <input
                type="checkbox"
                checked={filtres.encours}
                onChange={(e) => changer('encours')(e.target.checked)}
              />
              Encours uniquement
            </label>
          </li>
        </ul>
      </fieldset>
      {cases('statuts', 'Statut', ids(LISTE_STATUTS), { libelle: libelles(LISTE_STATUTS) })}
      {cases('scpis', 'SCPI', ids(options.scpis), {
        libelle: libelles(options.scpis),
        recherche: true,
      })}
      {cases('gerants', 'Société de gestion', options.gerants, { recherche: true })}
      {cases('types', 'Type', ids(LISTE_TYPES), { libelle: libelles(LISTE_TYPES) })}
      {cases('modes', 'Mode d’investissement', ids(LISTE_MODES), {
        libelle: libelles(LISTE_MODES),
      })}
      <fieldset className="filtres__groupe">
        <legend className="filtres__titre">Période de souscription</legend>
        <div className="portefeuille__dates">
          <label>
            Du
            <input
              type="date"
              value={filtres.du}
              max={filtres.au || undefined}
              onChange={(e) => changer('du')(e.target.value)}
            />
          </label>
          <label>
            Au
            <input
              type="date"
              value={filtres.au}
              min={filtres.du || undefined}
              onChange={(e) => changer('au')(e.target.value)}
            />
          </label>
        </div>
      </fieldset>
      <Boutons
        titre="Période d’affichage des revenus"
        choix={PERIODES_REVENUS}
        valeur={filtres.periodeRevenus}
        onChange={changer('periodeRevenus')}
      />
      <Boutons
        titre="Jouissance"
        choix={CHOIX_JOUISSANCE}
        valeur={filtres.jouissance}
        onChange={changer('jouissance')}
      />
      <Boutons
        titre="Localisation"
        choix={CHOIX_LOCALISATION}
        valeur={filtres.localisation}
        onChange={changer('localisation')}
      />
      {cases('pays', 'Pays', options.pays, mode('modePays', 'pays'))}
      {cases('secteurs', 'Secteur', options.secteurs, mode('modeSecteurs', 'secteurs'))}
      {cases('tranches', 'Tranche de montant', ids(TRANCHES), { libelle: libelles(TRANCHES) })}
      {options.montant.min !== null && (
        <CurseurPlage
          titre="Montant du dossier"
          unite="€"
          pas={10}
          plage={filtres.montant}
          bornes={options.montant}
          onChange={changer('montant')}
        />
      )}
    </>
  );
}

// Résumé des filtres choisis, en bas du panneau : les critères reliés par ET (Catalogue)
function VotreRecherche({ filtres, options }) {
  const parties = phraseRecherche(filtres, options);
  return (
    <p className="filtres__recherche" aria-live="polite">
      <span className="filtres__recherche-titre">Votre recherche</span>
      {parties.length === 0
        ? 'Tous mes dossiers'
        : parties.map((morceaux, i) => (
            <span key={i}>
              {i > 0 && (
                <>
                  {' '}
                  <span className="filtres__et">ET</span>{' '}
                </>
              )}
              {morceaux.map((m, j) =>
                typeof m === 'string' ? (
                  m
                ) : (
                  <span key={j} className="filtres__ou">
                    {m.liaison}
                  </span>
                ),
              )}
            </span>
          ))}
    </p>
  );
}

const focusables = (conteneur) => [...conteneur.querySelectorAll('button, input:not([disabled])')];

// Panneau ouvert sur la droite de l'écran, comme celui du Catalogue ; se ferme par la
// croix, « Voir … dossiers », Échap ou un clic à côté ; le focus reste dans le panneau
export function PanneauFiltres({ filtres, options, nombreDossiers, onChange, onFermer }) {
  const idTitre = useId();
  const fenetre = useRef(null);
  const fermer = useRef(null);
  useEffect(() => {
    fermer.current?.focus();
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = avant;
    };
  }, []);

  function surTouche(evenement) {
    if (evenement.key === 'Escape') {
      evenement.preventDefault();
      onFermer();
    } else if (evenement.key === 'Tab' && fenetre.current) {
      const elements = focusables(fenetre.current);
      const premier = elements[0];
      const dernier = elements.at(-1);
      if (evenement.shiftKey && document.activeElement === premier) {
        evenement.preventDefault();
        dernier.focus();
      } else if (!evenement.shiftKey && document.activeElement === dernier) {
        evenement.preventDefault();
        premier.focus();
      }
    }
  }

  const actifs = nombreFiltresActifs(filtres);
  return createPortal(
    <div
      className="filtres"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onFermer()}
      onKeyDown={surTouche}
    >
      <div
        ref={fenetre}
        className="filtres__panneau"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitre}
      >
        <div className="filtres__haut">
          <h2 id={idTitre} className="filtres__entete">
            Filtres
          </h2>
          <button
            ref={fermer}
            type="button"
            className="filtres__fermer"
            aria-label="Fermer les filtres"
            onClick={onFermer}
          >
            ×
          </button>
        </div>
        <div className="filtres__corps">
          <ContenuFiltres filtres={filtres} options={options} onChange={onChange} />
        </div>
        <VotreRecherche filtres={filtres} options={options} />
        <div className="filtres__bas">
          <button
            type="button"
            className="compte__bouton compte__bouton--secondaire"
            disabled={actifs === 0}
            onClick={() => onChange(FILTRES_VIDES)}
          >
            Réinitialiser
          </button>
          <button type="button" className="compte__bouton" onClick={onFermer}>
            {`Voir ${nombreDossiers} dossier${nombreDossiers > 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Bouton « Filtres » avec le nombre de filtres actifs (même bouton que le Catalogue)
export function BoutonFiltres({ refBouton, actifs, ouvert, onClick }) {
  return (
    <button
      ref={refBouton}
      type="button"
      aria-haspopup="dialog"
      className="barre-filtres__bouton"
      aria-expanded={ouvert}
      aria-label={actifs > 0 ? `Filtres, ${pluriel(actifs, 'actif')}` : undefined}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 6h16M7 12h10M10 18h4" />
      </svg>
      Filtres
      {actifs > 0 && <span className="barre-filtres__nombre">{actifs}</span>}
    </button>
  );
}

function Pastille({ pastille, filtres, onChange }) {
  return (
    <li className="pastille-filtre">
      {pastille.libelle}
      <button
        type="button"
        className="pastille-filtre__retirer"
        aria-label={`Retirer le filtre ${pastille.libelle}`}
        onClick={() => onChange(pastille.retirer(filtres))}
      >
        ×
      </button>
    </li>
  );
}

// Sous le bouton, seulement si des filtres sont actifs : « Réinitialiser les filtres », puis
// une bulle par critère à choix multiple (nom court, « Uniquement » si ce mode est choisi,
// une pastille par valeur) et une pastille seule pour les autres (Catalogue, US-10c)
export function FiltresActifs({ filtres, options, onChange }) {
  const groupes = groupesActifs(filtres, options);
  if (groupes.length === 0) return null;
  return (
    <div className="barre-filtres">
      <button
        type="button"
        className="barre-filtres__reinitialiser"
        onClick={() => onChange(FILTRES_VIDES)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
        </svg>
        Réinitialiser les filtres
      </button>
      <ul className="barre-filtres__groupes" aria-label="Filtres actifs">
        {groupes.map((groupe) =>
          groupe.titre ? (
            <li key={groupe.id} className="groupe-actif">
              <span className="groupe-actif__nom">{groupe.court}</span>
              {groupe.mode.code === 'uniquement' && (
                <span className="groupe-actif__mode">Uniquement</span>
              )}
              <ul className="groupe-actif__pastilles" aria-label={groupe.titre}>
                {groupe.pastilles.map((p) => (
                  <Pastille key={p.id} pastille={p} filtres={filtres} onChange={onChange} />
                ))}
              </ul>
            </li>
          ) : (
            <Pastille
              key={groupe.id}
              pastille={groupe.pastilles[0]}
              filtres={filtres}
              onChange={onChange}
            />
          ),
        )}
      </ul>
    </div>
  );
}
