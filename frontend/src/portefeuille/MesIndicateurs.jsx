// Bloc « Mes indicateurs » du portefeuille (US-19, SCPI-272), choix du BA : trois cartes sous
// le bandeau, avant « Mes investissements » (calcul : indicateurs.js, modèle C).
// Maquette F validée par le BA (« pastel aux couleurs de l'appli ») : cartes en dégradé pastel
// bleu ciel / turquoise / ocre, tuile d'icône des cartes SCPI à côté du libellé, chiffre en
// police des titres.
import { Icone } from '../investir/Elements.jsx';
import { formaterEuros, formaterMontantCalcule } from '../utils/format.js';
import { indicateurs } from './indicateurs.js';
import { moisLong } from './revenus.js';
import './indicateurs.css';

// « octobre 2026 » -> « Octobre 2026 »
const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);

function Indicateur({ icone, ton, couleur, libelle, valeur, detail }) {
  return (
    <li className={`indicateurs__carte indicateurs__carte--${couleur}`}>
      <span className="indicateurs__libelle">
        <span className={`portefeuille__tuile portefeuille__tuile--${ton}`} aria-hidden="true">
          <Icone nom={icone} />
        </span>
        {libelle}
      </span>
      <strong className="indicateurs__valeur">{valeur}</strong>
      <span className="indicateurs__detail">{detail}</span>
    </li>
  );
}

// versements : revenus reçus des dossiers affichés (US-18), null s'ils ne sont pas connus
// (« Non communiqué »). Tout ce qui vient de l'acquis est libellé « estimé ».
export default function MesIndicateurs({ scpis, versements, aujourdHui }) {
  const { investi, mois, revenusMensuels, verse, enAttente } = indicateurs(
    scpis,
    versements,
    aujourdHui,
  );
  return (
    <section aria-labelledby="mes-indicateurs">
      <h2 id="mes-indicateurs" className="sr-only">
        Mes indicateurs
      </h2>
      <ul className="indicateurs">
        <Indicateur
          icone="prix"
          ton="violet"
          couleur="bleu"
          libelle="Montant total investi"
          valeur={formaterEuros(investi)}
          detail="Investissements actifs"
        />
        <Indicateur
          icone="horloge"
          ton="turquoise"
          couleur="turquoise"
          libelle="Revenus mensuels estimés"
          valeur={formaterMontantCalcule(revenusMensuels)}
          detail={`${majuscule(moisLong(mois))} · avant fiscalité`}
        />
        <Indicateur
          icone="virement"
          ton="orange"
          couleur="ocre"
          libelle="Revenus versés"
          valeur={formaterMontantCalcule(verse)}
          detail={`En attente de versement (estimé) : ${formaterMontantCalcule(enAttente)}`}
        />
      </ul>
    </section>
  );
}
