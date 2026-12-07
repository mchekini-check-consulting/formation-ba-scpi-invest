// Écran « Programmer un versement » (US-17, SCPI-265), à l'adresse /versements/nouveau
// (C1 : ?scpi=<id> présélectionne la SCPI), ouvert par l'entrée « Versements programmés »
// du menu et le lien de la Fiche. Accessible même sans aucun investissement :
//   - choix de la SCPI ; message si elle ne propose pas le versement programmé ;
//   - sélecteur du parcours, présélectionné selon la détention de la SCPI (règle 3) ;
//   - « Investissement initial » (première souscription, règles US-11), puis « Versement
//     programmé » : parts par échéance, intervalle, premier prélèvement, IBAN, mandat SEPA ;
//   - échéancier : 3 premières échéances et total sur 12 mois (règle 12) ;
//   - validation -> confirmation « Votre versement programmé est actif. » (règle 13).
// En-tête : bandeau commun (maquette « en-têtes homogènes ») qui résume la saisie en cours.
// Les règles sont refaites par le backend (backend/src/versements/).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { deconnecter } from '../auth.js';
import { LienInterne } from '../MiseEnPage.jsx';
import BandeauPage from '../navigation/BandeauPage.jsx';
import PageApplication from '../navigation/PageApplication.jsx';
import { formaterEuros, formaterMontantCalcule } from '../utils/format.js';
import { pluriel } from '../utils/pluriel.js';
import { creerVersement, lireContexteVersement } from './api.js';
import {
  chiffresSeulement,
  CONFIRMATION,
  demande,
  evaluer,
  formaterDate,
  formaterIban,
  INTERVALLE_PAR_DEFAUT,
  KYC_NON_VALIDE,
  libelleIntervalle,
  libelleParts,
  minimumParts,
  PARCOURS,
  parcoursInitial,
} from './versement.js';
import '../fiche/fiche.css';
import '../investir/investir.css';
import './versements.css';

function naviguer(url) {
  window.location.assign(url);
}

const SOUSTITRE = 'Investissez à intervalle régulier par prélèvement SEPA, en pleine propriété.';
const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);

// Pastilles du bandeau : rythme du versement (parts, périodicité, premier prélèvement)
function pastillesRythme(parts, intervalle, premier) {
  return [
    parts > 0 && `${pluriel(parts, 'part')} par échéance`,
    intervalle && majuscule(libelleIntervalle(intervalle)),
    premier && `1er prélèvement le ${formaterDate(premier)}`,
  ]
    .filter(Boolean)
    .map((libelle) => ({ libelle }));
}

// Résumé de la saisie en cours : seulement ce qui est connu et valide ; montant par
// échéance dès qu'il est calculable (SCPI avec prix de part, nombre de parts valide)
function resumeSaisie(scpi, saisie, evaluation) {
  const { erreurs } = evaluation;
  if (!scpi || erreurs.scpi) return { nom: scpi?.nom };
  return {
    nom: scpi.nom,
    pastilles: pastillesRythme(
      erreurs.nombreParts ? 0 : Number(saisie.nombreParts),
      erreurs.intervalle ? null : Number(saisie.intervalle),
      erreurs.date ? null : saisie.date,
    ),
    montant: erreurs.nombreParts ? undefined : evaluation.montant,
  };
}

// Bandeau commun : « Retour à la fiche » seulement si l'écran est ouvert depuis une fiche
// (?scpi=) ; SCPI choisie en surtitre ; montant par échéance à droite
function BandeauVersement({ scpiDemandee, nom, pastilles, montant }) {
  return (
    <BandeauPage
      retour={
        scpiDemandee
          ? { to: `/catalogue/${scpiDemandee}`, libelle: 'Retour à la fiche' }
          : undefined
      }
      surtitre={
        nom ? (
          <>
            Versements programmés · <strong>{nom}</strong>
          </>
        ) : (
          'Versements programmés'
        )
      }
      titre="Programmer un versement"
      soustitre={SOUSTITRE}
      pastilles={pastilles}
      chiffre={
        montant === undefined
          ? undefined
          : { libelle: 'Montant par échéance', valeur: formaterEuros(montant) }
      }
      actions={
        <LienInterne to="/portefeuille" className="fiche__bouton">
          Voir mon portefeuille
        </LienInterne>
      }
    />
  );
}

// Champ texte avec son message d'erreur (affiché une fois le champ modifié)
function Champ({ id, libelle, valeur, changer, erreur, aide, ...attributs }) {
  return (
    <div className="investir__parts">
      <label htmlFor={id}>{libelle}</label>
      <input
        id={id}
        value={valeur}
        onChange={(e) => changer(e.target.value)}
        aria-invalid={Boolean(erreur)}
        aria-describedby={aide ? `${id}-aide` : undefined}
        {...attributs}
      />
      {erreur && (
        <p className="investir__erreur" role="alert">
          {erreur}
        </p>
      )}
      {aide && (
        <p id={`${id}-aide`} className="investir__aide">
          {aide}
        </p>
      )}
    </div>
  );
}

function SelecteurParcours({ parcours, choisir }) {
  return (
    <fieldset className="versement__parcours">
      <legend>Votre situation</legend>
      <div className="versement__positions">
        {PARCOURS.map((p) => (
          <label
            key={p.id}
            className={
              p.id === parcours
                ? 'versement__position versement__position--choisie'
                : 'versement__position'
            }
          >
            <input
              type="radio"
              name="parcours"
              value={p.id}
              checked={p.id === parcours}
              onChange={() => choisir(p.id)}
            />
            {p.libelle}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const libellePrelevements = (n) => `${n} prélèvement${n > 1 ? 's' : ''}`;

// Liste des échéances (date et montant), dans l'échéancier et la confirmation
function Echeances({ dates, montant }) {
  return (
    <ol className="versement__echeances">
      {dates.map((date) => (
        <li key={date}>
          <span>{formaterDate(date)}</span>
          <strong>{formaterEuros(montant)}</strong>
        </li>
      ))}
    </ol>
  );
}

function Echeancier({ evaluation }) {
  const { echeancier } = evaluation;
  return (
    <section className="fiche__carte-blanche versement__echeancier" aria-labelledby="echeancier">
      <h2 id="echeancier" className="fiche__titre-section">
        Échéancier prévisionnel
      </h2>
      {echeancier ? (
        <>
          <Echeances dates={echeancier.echeances} montant={evaluation.montant} />
          <p className="investir__montant">
            <span>{`Total sur 12 mois (${libellePrelevements(echeancier.nombreSur12Mois)})`}</span>
            <strong>{formaterMontantCalcule(echeancier.totalSur12Mois)}</strong>
          </p>
        </>
      ) : (
        <p className="investir__aide">
          L’échéancier s’affiche dès que le nombre de parts, l’intervalle et la date sont valides.
        </p>
      )}
    </section>
  );
}

function InvestissementInitial({ scpi, saisie, evaluation, changer, erreur }) {
  const minimum = scpi.minimum ? `, minimum à investir ${formaterEuros(scpi.minimum)}` : '';
  return (
    <section
      className="fiche__carte-blanche investir__demande"
      aria-labelledby="investissement-initial"
    >
      <h2 id="investissement-initial" className="fiche__titre-section">
        Investissement initial
      </h2>
      <Champ
        id="parts-initiales"
        libelle="Nombre de parts"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        valeur={saisie.partsInitiales}
        changer={(v) => changer('partsInitiales', chiffresSeulement(v))}
        erreur={erreur('partsInitiales')}
        aide={`Pleine propriété. Montant : ${formaterEuros(evaluation.montantInitial ?? 0)}${minimum}.`}
      />
    </section>
  );
}

function SaisieVersement({ scpi, contexte, saisie, evaluation, changer, erreur }) {
  return (
    <section
      className="fiche__carte-blanche investir__demande"
      aria-labelledby="versement-programme"
    >
      <h2 id="versement-programme" className="fiche__titre-section">
        Versement programmé
      </h2>
      <Champ
        id="parts-echeance"
        libelle="Nombre de parts à chaque échéance"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        valeur={saisie.nombreParts}
        changer={(v) => changer('nombreParts', chiffresSeulement(v))}
        erreur={erreur('nombreParts')}
        aide={`Nombre entier, chiffres uniquement. Montant prélevé : ${formaterEuros(evaluation.montant)} par échéance, en pleine propriété.`}
      />
      <Champ
        id="intervalle"
        libelle="Intervalle (en mois)"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        valeur={saisie.intervalle}
        changer={(v) => changer('intervalle', chiffresSeulement(v))}
        erreur={erreur('intervalle')}
        aide="De 1 à 12 mois."
      />
      <Champ
        id="date"
        libelle="Date du premier prélèvement"
        type="date"
        min={contexte.datePremierPrelevementMin}
        valeur={saisie.date}
        changer={(v) => changer('date', v)}
        erreur={erreur('date')}
        aide={`Au plus tôt le ${formaterDate(contexte.datePremierPrelevementMin)}.`}
      />
      <Champ
        id="iban"
        libelle="IBAN du compte à prélever"
        type="text"
        autoComplete="off"
        spellCheck={false}
        valeur={saisie.iban}
        changer={(v) => changer('iban', formaterIban(v))}
        erreur={erreur('iban')}
      />
      <label className="versement__mandat">
        <input
          type="checkbox"
          checked={saisie.mandat}
          onChange={(e) => changer('mandat', e.target.checked)}
        />
        <span>
          J’accepte le mandat de prélèvement SEPA : j’autorise {scpi.nom} à prélever ce compte à
          chaque échéance, et ma banque à débiter les montants indiqués.
        </span>
      </label>
    </section>
  );
}

function Envoi({ erreurEnvoi, desactive, envoi, valider }) {
  return (
    <>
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
      <button type="button" className="investir__valider" disabled={desactive} onClick={valider}>
        {envoi ? 'Envoi en cours…' : 'Activer mon versement programmé →'}
      </button>
    </>
  );
}

// Choix de la SCPI (seulement celles qui proposent le versement programmé) et du parcours
function ChoixScpi({ scpis, scpi, erreurScpi, parcours, choisirScpi, choisirParcours }) {
  return (
    <section className="fiche__carte-blanche investir__demande" aria-labelledby="choix-scpi">
      <h2 id="choix-scpi" className="fiche__titre-section">
        SCPI
      </h2>
      <div className="investir__parts">
        <label htmlFor="scpi">SCPI du versement</label>
        <select
          id="scpi"
          value={scpi?.id ?? ''}
          onChange={(e) => choisirScpi(e.target.value)}
          aria-invalid={Boolean(erreurScpi)}
        >
          <option value="">Choisissez une SCPI</option>
          {scpis.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nom}
            </option>
          ))}
        </select>
        {erreurScpi && (
          <p className="investir__erreur" role="alert">
            {erreurScpi}
          </p>
        )}
        {Boolean(scpi?.prixPart) && (
          <p className="investir__aide">Prix de part : {formaterEuros(scpi.prixPart)}</p>
        )}
      </div>
      {scpi && <SelecteurParcours parcours={parcours} choisir={choisirParcours} />}
    </section>
  );
}

function Formulaire({ contexte, scpiDemandee, envoyer, page }) {
  const [scpiId, setScpiId] = useState(() =>
    contexte.scpis.some((s) => s.id === scpiDemandee) ? scpiDemandee : null,
  );
  const scpi = contexte.scpis.find((s) => s.id === scpiId) ?? null;
  // Liste : seulement les SCPI qui proposent le versement programmé. Exception : la SCPI
  // demandée depuis sa fiche reste affichée, avec le message « non disponible » (scénario Jira)
  const proposees = contexte.scpis.filter((s) => s.versementProgramme || s.id === scpiDemandee);
  const [saisie, setSaisie] = useState(() => ({
    parcours: parcoursInitial(scpi),
    partsInitiales: scpi ? String(minimumParts(scpi) ?? 1) : '1',
    nombreParts: '1',
    intervalle: INTERVALLE_PAR_DEFAUT,
    date: contexte.datePremierPrelevementMin,
    iban: '',
    mandat: false,
  }));
  const [modifies, setModifies] = useState(() => new Set());
  const [envoi, setEnvoi] = useState(false);
  const [erreurEnvoi, setErreurEnvoi] = useState('');
  const evaluation = evaluer(saisie, scpi, contexte.datePremierPrelevementMin);
  const erreur = (champ) => (modifies.has(champ) ? evaluation.erreurs[champ] : undefined);

  const changer = (champ, valeur) => {
    setSaisie((s) => ({ ...s, [champ]: valeur }));
    setModifies((m) => new Set(m).add(champ));
    setErreurEnvoi('');
  };

  function choisirScpi(valeur) {
    const id = valeur === '' ? null : Number(valeur);
    const choisie = contexte.scpis.find((s) => s.id === id) ?? null;
    setScpiId(id);
    // Règle 3 : parcours selon la détention de la nouvelle SCPI ; parts initiales du minimum
    setSaisie((s) => ({
      ...s,
      parcours: parcoursInitial(choisie),
      partsInitiales: choisie ? String(minimumParts(choisie) ?? 1) : s.partsInitiales,
    }));
    setErreurEnvoi('');
  }

  async function valider() {
    setEnvoi(true);
    setErreurEnvoi('');
    try {
      await envoyer(demande(scpi, saisie));
    } catch (err) {
      setErreurEnvoi(err.status === 403 ? KYC_NON_VALIDE : err.message);
      setEnvoi(false);
    }
  }

  const premiere = saisie.parcours === 'premiere_souscription';
  const erreurScpi = scpi ? evaluation.erreurs.scpi : undefined;
  return page(
    resumeSaisie(scpi, saisie, evaluation),
    <div className="fiche investir versement">
      <ChoixScpi
        scpis={proposees}
        scpi={scpi}
        erreurScpi={erreurScpi}
        parcours={saisie.parcours}
        choisirScpi={choisirScpi}
        choisirParcours={(p) => changer('parcours', p)}
      />

      {scpi && !erreurScpi && (
        <>
          {premiere && (
            <InvestissementInitial
              scpi={scpi}
              saisie={saisie}
              evaluation={evaluation}
              changer={changer}
              erreur={erreur}
            />
          )}

          <div className="investir__colonnes">
            <SaisieVersement
              scpi={scpi}
              contexte={contexte}
              saisie={saisie}
              evaluation={evaluation}
              changer={changer}
              erreur={erreur}
            />

            <Echeancier evaluation={evaluation} />
          </div>

          <Envoi
            erreurEnvoi={erreurEnvoi}
            desactive={!evaluation.valide || envoi}
            envoi={envoi}
            valider={valider}
          />
        </>
      )}
    </div>,
  );
}

function DossierInitial({ dossier }) {
  return (
    <p>
      <span>
        {`Votre investissement initial de ${libelleParts(dossier.nombreParts)} (${formaterEuros(dossier.montant)}) a été envoyé à la SCPI : `}
      </span>
      <LienInterne to={`/demandes/${dossier.id}`}>
        {`suivre la demande ${dossier.numero}`}
      </LienInterne>
      <span>.</span>
    </p>
  );
}

function Confirmation({ versement }) {
  return (
    <section
      className="fiche__carte-blanche investir__demande versement__confirmation"
      aria-labelledby="confirmation"
    >
      <h2 id="confirmation" className="fiche__titre-section">
        <span role="status">{CONFIRMATION}</span>
      </h2>
      <p>
        <span>{`${versement.scpiNom} : ${libelleParts(versement.nombreParts)}, soit `}</span>
        <strong>{formaterEuros(versement.montant)}</strong>
        <span>{` ${libelleIntervalle(versement.intervalleMois)} (versement ${versement.numero}).`}</span>
      </p>
      <p>Prochaines échéances :</p>
      <Echeances dates={versement.echeances} montant={versement.montant} />
      {versement.dossierInitial && <DossierInitial dossier={versement.dossierInitial} />}
    </section>
  );
}

export default function ProgrammerVersement({
  lire = lireContexteVersement,
  creer = creerVersement,
  seDeconnecter = deconnecter,
  allerA = naviguer,
  chargerIdentite,
}) {
  const [parametres] = useSearchParams();
  const scpiDemandee = Number(parametres.get('scpi')) || null;
  const [etat, setEtat] = useState({ contexte: null, alerte: '' });
  const [versement, setVersement] = useState(null);

  useEffect(() => {
    let actif = true;
    lire()
      .then((contexte) => actif && setEtat({ contexte, alerte: '' }))
      .catch((err) => {
        if (!actif) return;
        if (err.status === 401) allerA('/connexion');
        else setEtat({ contexte: null, alerte: err.status === 403 ? KYC_NON_VALIDE : err.message });
      });
    return () => {
      actif = false;
    };
  }, [lire, allerA]);

  async function quitter() {
    await seDeconnecter();
    allerA('/');
  }

  // Mise en page commune ; resume : SCPI, pastilles et montant affichés dans le bandeau
  const page = (resume, contenu) => (
    <PageApplication
      titre="Programmer un versement"
      actif="versements"
      seDeconnecter={quitter}
      chargerIdentite={chargerIdentite}
      bandeau={<BandeauVersement scpiDemandee={scpiDemandee} {...resume} />}
    >
      {contenu}
    </PageApplication>
  );

  if (versement) {
    return page(
      {
        nom: versement.scpiNom,
        pastilles: pastillesRythme(
          versement.nombreParts,
          versement.intervalleMois,
          versement.echeances[0],
        ),
        montant: versement.montant,
      },
      <Confirmation versement={versement} />,
    );
  }
  if (etat.contexte) {
    return (
      <Formulaire
        contexte={etat.contexte}
        scpiDemandee={scpiDemandee}
        envoyer={async (saisie) => setVersement(await creer(saisie))}
        page={page}
      />
    );
  }
  return page(
    {},
    etat.alerte ? (
      <p className="compte__alerte" role="alert">
        {etat.alerte}
      </p>
    ) : (
      <p className="compte__texte">Chargement…</p>
    ),
  );
}
