// Bloc « Mes versements programmés » du portefeuille (US-21, SCPI-268), sous « Mes
// investissements » (choix du BA) :
//   règle 1 : une ligne par versement (SCPI, parts et montant par échéance, intervalle,
//     prochaine échéance, cumul versé, statut) ; si le dernier prélèvement a été rejeté
//     (US-18), sa date et son motif ;
//   règle 2 : l'écran n'affiche pas le bloc sans versement (Portefeuille.jsx).
// Le lien « Programmer un versement » (règle 3) est dans le bandeau, toujours visible.
// Ordre reçu du backend : prochaine échéance la plus proche d'abord.
import { formaterDate } from '../investir/demande.js';
import { Icone } from '../investir/Elements.jsx';
import { formaterEuros } from '../utils/format.js';
import { echeance, libelleStatutVersement, texteRejet } from './versements-programmes.js';
import './versements-programmes.css';

function LigneVersement({ versement }) {
  const rejet = texteRejet(versement);
  return (
    <li className="versements-portefeuille__ligne">
      <span className="portefeuille__tuile portefeuille__tuile--turquoise" aria-hidden="true">
        <Icone nom="horloge" />
      </span>
      <span className="versements-portefeuille__scpi">
        <strong>{versement.scpiNom}</strong>
        <span>{echeance(versement)}</span>
      </span>
      <span className="versements-portefeuille__info">
        <span>Prochaine échéance</span>
        <strong>{formaterDate(versement.prochaineEcheanceLe)}</strong>
      </span>
      <span className="versements-portefeuille__info">
        <span>Cumul versé</span>
        <strong>{formaterEuros(versement.cumulVerse)}</strong>
      </span>
      <span className={`portefeuille__statut versements-portefeuille__statut--${versement.statut}`}>
        {libelleStatutVersement(versement.statut)}
      </span>
      {rejet && <p className="versements-portefeuille__rejet">{rejet}</p>}
    </li>
  );
}

export default function MesVersements({ versements }) {
  return (
    <section className="portefeuille__bloc" aria-labelledby="mes-versements">
      <h2 id="mes-versements" className="portefeuille__titre-bloc">
        Mes versements programmés
      </h2>
      <ul className="versements-portefeuille">
        {versements.map((versement) => (
          <LigneVersement key={versement.id} versement={versement} />
        ))}
      </ul>
    </section>
  );
}
