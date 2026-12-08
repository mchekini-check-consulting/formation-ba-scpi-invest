// Comparateur (US-04) : jusqu'à 3 SCPI côte à côte, choisies dans des listes déroulantes
// ou passées dans l'adresse (/comparaison?scpi=3,7, convention C1). La meilleure valeur
// de chaque ligne chiffrée est mise en évidence ; le revenu brut est estimé pour le
// montant saisi (jamais enregistré).
// Maquette BA : photo du Catalogue au-dessus de chaque liste, critères précédés d'une icône
// colorée, montant à investir dans le coin en haut à gauche du tableau. Ouvert depuis la
// Fiche (?fiche=<id>, fiche/donnees.js) : « Retour à la fiche » dans le bandeau, gardé dans
// l'adresse quand la sélection change.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { deconnecter } from '../auth.js';
import { formaterCapitalisation } from '../catalogue/format.js';
import { photoScpi } from '../catalogue/photos.js';
import Icone from '../fiche/Icone.jsx';
import { LienInterne } from '../MiseEnPage.jsx';
import { adresseDe, avecRetour } from '../navigation/retour.js';
import BandeauPage from '../navigation/BandeauPage.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import {
  absent,
  formaterEuros,
  formaterMontantCalcule,
  formaterTaux,
  NON_COMMUNIQUE,
} from '../utils/format.js';
import ListeAvecRecherche from '../utils/ListeAvecRecherche.jsx';
import { accord, pluriel } from '../utils/pluriel.js';
import { lireComparables } from './api.js';
import {
  EMPLACEMENTS,
  libelleEvolution,
  lireSelection,
  meilleureValeur,
  montantMinimalCommun,
  revenuEstime,
} from './calculs.js';
import './comparaison.css';

const VIDE = Array(EMPLACEMENTS).fill(null);

const ouiNon = (valeur) => (absent(valeur) ? NON_COMMUNIQUE : valeur ? 'Oui' : 'Non');
const texteOuNc = (texte) => (absent(texte) ? NON_COMMUNIQUE : texte);
const principal = (valeur) =>
  valeur ? `${valeur.libelle} (${formaterTaux(valeur.part)})` : NON_COMMUNIQUE;

function evolution({ evolutionPrix: e }) {
  if (!e) return NON_COMMUNIQUE;
  const signe = e.variation > 0 ? '+' : '';
  return `${formaterEuros(e.debut.prix)} → ${formaterEuros(e.fin.prix)} (${signe}${formaterTaux(e.variation)})`;
}

// Lignes du tableau, sous le revenu estimé (libelle : texte, ou fonction des SCPI choisies).
// valeur + sens : ligne où la meilleure valeur
// est mise en évidence (sens 'max' : la plus haute, 'min' : la plus basse).
// icone + ton : pastille colorée devant le libellé (icônes et couleurs de la Fiche)
const LIGNES = [
  {
    libelle: 'Taux de distribution',
    icone: 'taux',
    ton: 'turquoise',
    valeur: (s) => s.tauxDistribution,
    sens: 'max',
    texte: (s) => formaterTaux(s.tauxDistribution),
    detail: (s) => (absent(s.tauxDistribution) || absent(s.anneeTaux) ? null : `en ${s.anneeTaux}`),
  },
  {
    libelle: 'Prix de part',
    icone: 'prix',
    ton: 'violet',
    texte: (s) => formaterEuros(s.prixPart),
  },
  {
    libelle: libelleEvolution,
    icone: 'evolution',
    ton: 'bleu',
    texte: evolution,
    detail: ({ evolutionPrix: e }) => (e ? `de ${e.debut.annee} à ${e.fin.annee}` : null),
  },
  {
    libelle: 'Minimum à investir',
    icone: 'minimum',
    ton: 'turquoise',
    valeur: (s) => s.minimum,
    sens: 'min',
    texte: (s) => formaterEuros(s.minimum),
  },
  {
    libelle: 'Capitalisation',
    icone: 'capitalisation',
    ton: 'orange',
    valeur: (s) => s.capitalisation,
    sens: 'max',
    texte: (s) =>
      absent(s.capitalisation) ? NON_COMMUNIQUE : formaterCapitalisation(s.capitalisation),
  },
  {
    libelle: 'Frais de souscription',
    icone: 'souscription',
    ton: 'violet',
    valeur: (s) => s.fraisSouscription,
    sens: 'min',
    texte: (s) => formaterTaux(s.fraisSouscription),
  },
  {
    libelle: 'Frais de gestion',
    icone: 'gestion',
    ton: 'orange',
    valeur: (s) => s.fraisGestion,
    sens: 'min',
    texte: (s) => formaterTaux(s.fraisGestion),
  },
  {
    libelle: 'Délai de jouissance',
    icone: 'delai',
    ton: 'rose',
    valeur: (s) => s.delaiJouissance,
    sens: 'min',
    texte: (s) => (absent(s.delaiJouissance) ? NON_COMMUNIQUE : `${s.delaiJouissance} mois`),
  },
  {
    libelle: 'Fréquence des loyers',
    icone: 'frequence',
    ton: 'turquoise',
    texte: (s) => texteOuNc(s.frequence),
  },
  {
    libelle: 'Démembrement',
    icone: 'demembrement',
    ton: 'bleu',
    texte: (s) => ouiNon(s.demembrement),
  },
  {
    libelle: 'Versement programmé',
    icone: 'versement',
    ton: 'mauve',
    texte: (s) => ouiNon(s.versementProgramme),
  },
  {
    libelle: 'Pays principal',
    icone: 'pays',
    ton: 'bleu',
    texte: (s) => principal(s.paysPrincipal),
  },
  {
    libelle: 'Secteur principal',
    icone: 'secteur',
    ton: 'rose',
    texte: (s) => principal(s.secteurPrincipal),
  },
];

// En-tête d'une colonne : photo du Catalogue (illustration, ne représente pas les biens de
// la SCPI) ou emplacement vide, au-dessus de la liste de choix
function PhotoColonne({ scpi }) {
  if (!scpi) {
    return (
      <span className="comparateur__photo comparateur__photo--vide" aria-hidden="true">
        <Icone nom="capitalisation" />
      </span>
    );
  }
  return (
    <img className="comparateur__photo" src={photoScpi(scpi.id, scpi.nom)} alt="" loading="lazy" />
  );
}

function Cellule({ texte, detail, meilleur }) {
  return (
    <td className={meilleur ? 'comparateur__meilleur' : undefined}>
      {texte}
      {meilleur && <span className="sr-only"> (meilleure valeur)</span>}
      {detail && <small className="comparateur__detail">{detail}</small>}
    </td>
  );
}

// remplir : met dans le champ le plus petit montant accepté par toutes les SCPI choisies
function CelluleRevenu({ revenu, meilleur, remplir }) {
  switch (revenu.etat) {
    case 'sansMontant':
      return <Cellule texte="—" detail="Saisissez un montant" />;
    case 'sousMinimum':
      return (
        <Cellule
          texte="—"
          detail={
            <button type="button" className="comparateur__remplir" onClick={remplir}>
              Montant inférieur au minimum à investir ({formaterEuros(revenu.seuil)})
            </button>
          }
        />
      );
    case 'nonCommunique':
      return <Cellule texte={NON_COMMUNIQUE} />;
    default:
      return (
        <Cellule
          texte={`${formaterMontantCalcule(revenu.annuel)} par an`}
          detail={`${pluriel(revenu.parts, 'part')} · ${formaterEuros(revenu.investi)} investis · ${formaterMontantCalcule(revenu.mensuel)} par mois`}
          meilleur={meilleur}
        />
      );
  }
}

// Ligne chiffrée : chaque SCPI choisie, la meilleure mise en évidence ; emplacement vide : —
function Ligne({ libelle, icone, ton, choisies, valeurs, sens, cellule }) {
  const meilleure = sens ? meilleureValeur(valeurs, sens) : null;
  return (
    <tr>
      <th scope="row">
        <span className="comparateur__libelle">
          <span className={`comparateur__icone comparateur__icone--${ton}`}>
            <Icone nom={icone} />
          </span>
          {libelle}
        </span>
      </th>
      {choisies.map((scpi, i) =>
        scpi ? (
          cellule(scpi, i, meilleure !== null && valeurs[i] === meilleure)
        ) : (
          <td key={i} className="comparateur__vide">
            —
          </td>
        ),
      )}
    </tr>
  );
}

function naviguer(url) {
  window.location.assign(url);
}

export default function Comparateur({
  lire = lireComparables,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
}) {
  const [parametres] = useSearchParams();
  const naviguerDansLaPage = useNavigate();
  // Adresse du comparateur (sélection comprise), pour « Retour au comparateur » sur Simuler
  // et Investir
  const ici = adresseDe(useLocation());
  // La sélection de l'adresse n'est lue qu'à l'ouverture
  const [selectionInitiale] = useState(() => parametres.get('scpi'));
  const [ficheOrigine] = useState(() => parametres.get('fiche'));
  const [scpis, setScpis] = useState(null);
  const [alerte, setAlerte] = useState('');
  const [emplacements, setEmplacements] = useState(VIDE);
  const [saisie, setSaisie] = useState('');
  const champMontant = useRef(null);

  useEffect(() => {
    let actif = true;
    lire()
      .then((resultat) => {
        if (!actif) return;
        setScpis(resultat);
        setEmplacements(lireSelection(selectionInitiale, resultat));
      })
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) allerA('/connexion');
        else setAlerte(err.message);
      });
    return () => {
      actif = false;
    };
  }, [lire, allerA, selectionInitiale]);

  // L'adresse suit la sélection : elle peut être partagée ou rechargée. Écrite telle
  // quelle (?scpi=3,7, C1) : les paramètres de React Router encoderaient la virgule.
  function choisir(nouveaux) {
    setEmplacements(nouveaux);
    const ids = nouveaux.filter((id) => id !== null);
    const morceaux = [
      ids.length ? `scpi=${ids.join(',')}` : null,
      ficheOrigine ? `fiche=${encodeURIComponent(ficheOrigine)}` : null,
    ].filter(Boolean);
    naviguerDansLaPage(
      { search: morceaux.length ? `?${morceaux.join('&')}` : '' },
      { replace: true },
    );
  }

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  const parId = new Map((scpis ?? []).map((s) => [s.id, s]));
  const choisies = emplacements.map((id) => parId.get(id) ?? null);
  const nombre = choisies.filter(Boolean).length;
  const montant = saisie === '' ? null : Number(saisie);
  const revenus = choisies.map((s) => (s ? revenuEstime(montant, s) : null));
  const remplirMinimum = () =>
    setSaisie(String(montantMinimalCommun(choisies.filter(Boolean)) ?? ''));

  // Avertissement « au moins 2 SCPI » : figé sous le bandeau
  const outils = scpis && nombre < 2 && (
    <p className="comparateur__info">Choisissez au moins 2 SCPI pour les comparer.</p>
  );

  // Montant à investir (maquette BA) : coin en haut à gauche du tableau, « € » dans le champ
  const montantAInvestir = (
    <div className="comparateur__montant">
      <label htmlFor="comparateur-montant">
        Montant que je souhaite investir<span className="sr-only"> (€)</span>
      </label>
      <div className="comparateur__saisie">
        <input
          ref={champMontant}
          id="comparateur-montant"
          inputMode="numeric"
          placeholder="Exemple : 10000"
          aria-describedby="comparateur-montant-aide"
          value={saisie}
          onChange={(e) => setSaisie(e.target.value.replace(/\D/g, ''))}
        />
        {saisie && (
          <button
            type="button"
            className="comparateur__effacer"
            aria-label="Effacer le montant"
            title="Effacer le montant"
            onClick={() => {
              setSaisie('');
              champMontant.current.focus();
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        <span className="comparateur__euro" aria-hidden="true">
          €
        </span>
      </div>
      <p id="comparateur-montant-aide" className="comparateur__aide">
        Le même montant est appliqué à chaque SCPI, converti en nombre entier de parts.
      </p>
    </div>
  );

  return (
    <PageApplication
      actif="comparaison"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      bandeau={
        <BandeauPage
          retour={
            ficheOrigine
              ? {
                  to: `/catalogue/${encodeURIComponent(ficheOrigine)}`,
                  libelle: 'Retour à la fiche',
                }
              : undefined
          }
          surtitre="Jusqu’à 3 SCPI côte à côte"
          titre="Comparer"
          pastilles={
            scpis
              ? [{ libelle: `${nombre} SCPI ${accord(nombre, 'choisie')} sur ${EMPLACEMENTS}` }]
              : []
          }
          actions={
            scpis && (
              <button type="button" className="fiche__bouton" onClick={() => choisir(VIDE)}>
                Vider la sélection
              </button>
            )
          }
        />
      }
      entete={outils}
    >
      {alerte && (
        <p className="compte__alerte" role="alert">
          {alerte}
        </p>
      )}
      {!scpis ? (
        !alerte && <p className="compte__texte">Chargement…</p>
      ) : (
        <>
          <div className="comparateur__defilement">
            <table className="comparateur__tableau">
              <thead>
                <tr>
                  <td className="comparateur__coin">{montantAInvestir}</td>
                  {emplacements.map((id, i) => (
                    <th key={i} scope="col">
                      <PhotoColonne scpi={choisies[i]} />
                      <label className="sr-only" htmlFor={`comparateur-scpi-${i}`}>
                        SCPI n° {i + 1}
                      </label>
                      <ListeAvecRecherche
                        id={`comparateur-scpi-${i}`}
                        placeholder="Choisir une SCPI"
                        vide="Aucune SCPI trouvée"
                        effacer={`Retirer ${parId.get(id)?.nom ?? 'la SCPI'} de la comparaison`}
                        valeur={id}
                        changer={(choisi) => choisir(emplacements.with(i, choisi))}
                        options={scpis.map((s) => {
                          const prise = s.id !== id && emplacements.includes(s.id);
                          return {
                            cle: s.id,
                            libelle: prise ? `${s.nom} (déjà choisie)` : s.nom,
                            desactivee: prise,
                          };
                        })}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Ligne
                  libelle="Revenu annuel brut estimé"
                  icone="revenu"
                  ton="vert"
                  choisies={choisies}
                  valeurs={revenus.map((r) => (r?.etat === 'ok' ? r.annuel : null))}
                  sens="max"
                  cellule={(_, i, meilleur) => (
                    <CelluleRevenu
                      key={i}
                      revenu={revenus[i]}
                      meilleur={meilleur}
                      remplir={remplirMinimum}
                    />
                  )}
                />
                {LIGNES.map(({ libelle, icone, ton, valeur, sens, texte, detail }) => (
                  <Ligne
                    key={typeof libelle === 'function' ? libelle.name : libelle}
                    libelle={typeof libelle === 'function' ? libelle(choisies) : libelle}
                    icone={icone}
                    ton={ton}
                    choisies={choisies}
                    valeurs={choisies.map((s) => (s && valeur ? valeur(s) : null))}
                    sens={sens}
                    cellule={(s, i, meilleur) => (
                      <Cellule key={i} texte={texte(s)} detail={detail?.(s)} meilleur={meilleur} />
                    )}
                  />
                ))}
                <tr>
                  <td />
                  {choisies.map((s, i) => (
                    <td key={i}>
                      {s && (
                        <div className="comparateur__actions">
                          <LienInterne
                            to={avecRetour(`/simulation?scpi=${s.id}:1`, ici)}
                            className="comparateur__lien"
                          >
                            Simuler
                          </LienInterne>
                          <LienInterne
                            to={avecRetour(`/investir/${s.id}`, ici)}
                            className="comparateur__lien comparateur__lien--principal"
                          >
                            Investir
                          </LienInterne>
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </PageApplication>
  );
}
