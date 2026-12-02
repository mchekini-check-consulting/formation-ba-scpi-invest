// En-tête de l'écran Simuler (maquette A1) : fil d'Ariane « Mes simulations › Nouvelle
// simulation » (ou le nom de la simulation rouverte), titre, et à droite les boutons
// « Mes simulations (N) » et « Enregistrer la simulation ». Le message affiché après un
// enregistrement (MessageEnregistrement) propose « Voir mes simulations ».
import { LienInterne } from '../MiseEnPage.jsx';
import './mes-simulations.css';

export function IconeMarquePage() {
  return (
    <svg className="mes-simulations__icone" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3h10v18l-5-4-5 4z" />
    </svg>
  );
}

export function EnteteSimulation({ ouverte, nombre, peutEnregistrer, ouvrirFenetre, bouton }) {
  return (
    <div className="entete-simulation">
      <div>
        <nav aria-label="Fil d’Ariane" className="entete-simulation__ariane">
          <LienInterne to="/simulations">Mes simulations</LienInterne>
          <span aria-hidden="true"> › </span>
          <span aria-current="page">{ouverte?.nom ?? 'Nouvelle simulation'}</span>
        </nav>
        <h1 id="titre-page" className="application__titre">
          Simuler
        </h1>
      </div>
      <div className="entete-simulation__actions">
        <LienInterne to="/simulations" className="compte__bouton compte__bouton--secondaire">
          <IconeMarquePage />
          <span>{nombre === null ? 'Mes simulations' : `Mes simulations (${nombre})`}</span>
        </LienInterne>
        <button
          ref={bouton}
          type="button"
          className="compte__bouton"
          disabled={!peutEnregistrer}
          onClick={ouvrirFenetre}
        >
          Enregistrer la simulation
        </button>
      </div>
    </div>
  );
}

export function MessageEnregistrement({ message }) {
  return (
    <div className="message-enregistrement" role="status">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12l5 5 9-10" />
      </svg>
      <span>{message.texte}</span>
      {message.lien && <LienInterne to="/simulations">Voir mes simulations</LienInterne>}
    </div>
  );
}
