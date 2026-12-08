// En-tête de l'écran Simuler : bandeau commun (BandeauPage, maquette « en-têtes
// homogènes »). Sur-titre : fil d'Ariane « Mes simulations › Nouvelle simulation » (ou le
// nom de la simulation rouverte) ; sous-titre : phrase d'introduction ; pastilles : durée
// de placement et taux d'imposition estimé ; à droite, les boutons « Mes simulations (N) »
// et « Enregistrer la simulation ». Le message affiché après un enregistrement
// (MessageEnregistrement) propose « Voir mes simulations ».
import { LienInterne } from '../MiseEnPage.jsx';
import BandeauPage from '../navigation/BandeauPage.jsx';
import './mes-simulations.css';

export function IconeMarquePage() {
  return (
    <svg className="mes-simulations__icone" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3h10v18l-5-4-5 4z" />
    </svg>
  );
}

// Le sur-titre du bandeau est un paragraphe : fil d'Ariane en <span role="navigation">
function FilAriane({ ouverte }) {
  return (
    <span role="navigation" aria-label="Fil d’Ariane" className="entete-simulation__ariane">
      <LienInterne to="/simulations">Mes simulations</LienInterne>
      <span aria-hidden="true"> › </span>
      <strong aria-current="page">{ouverte?.nom ?? 'Nouvelle simulation'}</strong>
    </span>
  );
}

export function EnteteSimulation({
  retour,
  ouverte,
  nombre,
  pastilles,
  peutEnregistrer,
  ouvrirFenetre,
  bouton,
}) {
  return (
    <BandeauPage
      retour={retour}
      surtitre={<FilAriane ouverte={ouverte} />}
      titre="Simuler"
      soustitre="Estimez les revenus d’un investissement en SCPI, avant et après impôt."
      pastilles={pastilles}
      actions={
        <>
          <LienInterne to="/simulations" className="fiche__bouton entete-simulation__bouton">
            <IconeMarquePage />
            <span>{nombre === null ? 'Mes simulations' : `Mes simulations (${nombre})`}</span>
          </LienInterne>
          <button
            ref={bouton}
            type="button"
            className="fiche__bouton fiche__bouton--principal"
            disabled={!peutEnregistrer}
            onClick={ouvrirFenetre}
          >
            Enregistrer la simulation
          </button>
        </>
      }
    />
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
