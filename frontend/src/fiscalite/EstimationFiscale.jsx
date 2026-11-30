// US-07 (SCPI-256) : bloc « Estimation fiscale de mes revenus de SCPI » de l'écran « Mes
// informations fiscales », sous le formulaire. Revenus des investissements actifs sur les
// 12 prochains mois (hors nue-propriété, rien pendant le délai de jouissance : choix du BA
// du 30/11/2026), impôt estimé et revenus nets (règle 9). Avec informations fiscales :
// parts, TMI (« 11 % → 30 % » et dépassement du plafond si elle change), taux moyen et
// détail France / étranger ; sans : bannière du taux forfaitaire (règle 8).
import { formaterEuros, formaterMontantCalcule, formaterTaux } from '../utils/format.js';
import {
  AUCUN_REVENU,
  BANNIERE_FORFAIT,
  ECHEC_ESTIMATION,
  TITRE_ESTIMATION,
  libellePeriode,
  libelleTmi,
} from './estimation.js';

function Chiffre({ libelle, valeur, fort = false }) {
  return (
    <div className={`estimation__chiffre${fort ? ' estimation__chiffre--fort' : ''}`}>
      <dt>{libelle}</dt>
      <dd>{valeur}</dd>
    </div>
  );
}

// Parts, TMI et taux moyen du foyer, revenus de SCPI compris (règles 2 à 4 et 9)
function Foyer({ estimation }) {
  const { foyer, avecScpi } = estimation;
  const depassement = avecScpi.tmi > foyer.tmi && avecScpi.depassement;
  return (
    <dl className="estimation__foyer">
      <Chiffre libelle="Parts de quotient familial" valeur={foyer.parts.toLocaleString('fr-FR')} />
      <div className="estimation__chiffre">
        <dt>TMI</dt>
        <dd>
          {libelleTmi(foyer.tmi, avecScpi.tmi)}
          {depassement && (
            <span className="estimation__depassement">
              {formaterEuros(Math.round(depassement.montant))} au-dessus de{' '}
              {formaterEuros(depassement.plafond)}
            </span>
          )}
        </dd>
      </div>
      <Chiffre libelle="Taux moyen" valeur={formaterTaux(avecScpi.tauxMoyen)} />
    </dl>
  );
}

// Détail France / étranger de l'impôt (règle 7)
function Detail({ estimation }) {
  return (
    <table className="estimation__detail">
      <caption>Détail de l’impôt estimé</caption>
      <tbody>
        <tr>
          <th scope="row">Impôt sur le revenu de la part française</th>
          <td>{formaterMontantCalcule(estimation.impotRevenuFrance)}</td>
        </tr>
        <tr>
          <th scope="row">Effet des revenus étrangers sur le taux</th>
          <td>{formaterMontantCalcule(estimation.impotRevenuEtranger)}</td>
        </tr>
        <tr>
          <th scope="row">Prélèvements sociaux (part française)</th>
          <td>{formaterMontantCalcule(estimation.prelevementsSociaux)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Contenu({ estimation }) {
  if (estimation.lignes.length === 0) return <p className="estimation__vide">{AUCUN_REVENU}</p>;
  return (
    <>
      {!estimation.avecInformations && (
        <p className="estimation__banniere" role="note">
          {BANNIERE_FORFAIT}
        </p>
      )}
      <dl className="estimation__chiffres">
        <Chiffre libelle="Revenus annuels" valeur={formaterMontantCalcule(estimation.revenus)} />
        <Chiffre libelle="Impôt estimé" valeur={formaterMontantCalcule(estimation.impot)} />
        <Chiffre
          libelle="Revenus nets d’impôt"
          valeur={formaterMontantCalcule(estimation.net)}
          fort
        />
      </dl>
      {estimation.avecInformations && (
        <>
          <Foyer estimation={estimation} />
          <Detail estimation={estimation} />
        </>
      )}
    </>
  );
}

// etat : 'chargement' | 'echec' | 'pret' (estimation renseignée)
export default function EstimationFiscale({ etat, estimation }) {
  let corps;
  if (etat === 'chargement') {
    corps = <p role="status">Calcul de l’estimation…</p>;
  } else if (etat === 'echec') {
    corps = (
      <p className="compte__alerte" role="alert">
        {ECHEC_ESTIMATION}
      </p>
    );
  } else {
    corps = <Contenu estimation={estimation} />;
  }
  return (
    <section className="estimation" aria-labelledby="titre-estimation">
      <h2 id="titre-estimation" className="estimation__titre">
        {TITRE_ESTIMATION}
      </h2>
      {estimation && (
        <p className="estimation__periode">
          Revenus de vos investissements actifs sur les 12 prochains mois (
          {libellePeriode(estimation.periode)}), sans revenu pendant le délai de jouissance.
        </p>
      )}
      {corps}
    </section>
  );
}
