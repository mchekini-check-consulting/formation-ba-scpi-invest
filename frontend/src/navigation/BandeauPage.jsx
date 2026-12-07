// En-tête commun des écrans connectés : bandeau bleu de la fiche SCPI et du portefeuille
// (maquettes « en-têtes homogènes »). Passé à PageApplication par sa prop `bandeau` ; il
// porte le titre de la page (<h1 id="titre-page">) et reste figé en haut de l'écran.
// - retour : { to, libelle } — lien de retour des écrans « enfants » (facultatif)
// - surtitre : texte court au-dessus du titre (ex. « Société de gestion · Iroko »)
// - soustitre : une phrase d'explication sous le titre
// - pastilles : liste de { libelle, classe? } (résumé de l'écran)
// - chiffre : { libelle, valeur } — chiffre clé turquoise à droite (facultatif)
// - actions : boutons de l'écran (LienInterne / button avec la classe fiche__bouton)
import '../fiche/fiche.css';
import { LienInterne } from '../MiseEnPage.jsx';

export default function BandeauPage({
  retour,
  surtitre,
  titre,
  soustitre,
  pastilles = [],
  chiffre,
  actions,
}) {
  return (
    <header className="fiche__bandeau bandeau-page">
      <svg className="fiche__cercles" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
        <circle cx="200" cy="200" r="190" />
        <circle cx="200" cy="200" r="140" />
        <circle cx="200" cy="200" r="90" />
      </svg>
      {retour && (
        <LienInterne to={retour.to} className="fiche__retour">
          <span className="fiche__retour-fleche" aria-hidden="true">
            ←
          </span>
          {retour.libelle}
        </LienInterne>
      )}
      <div className="fiche__identite">
        <div className="fiche__nom">
          {surtitre && <p className="fiche__gerant">{surtitre}</p>}
          <h1 id="titre-page" className="fiche__titre">
            {titre}
          </h1>
          {soustitre && <p className="bandeau-page__soustitre">{soustitre}</p>}
          {pastilles.length > 0 && (
            <ul className="fiche__pastilles" aria-label="Résumé">
              {pastilles.map(({ libelle, classe }) => (
                <li key={libelle} className={classe}>
                  {libelle}
                </li>
              ))}
            </ul>
          )}
        </div>
        {chiffre ? (
          <div className="fiche__taux">
            <p>{chiffre.libelle}</p>
            <p className="fiche__taux-valeur">{chiffre.valeur}</p>
          </div>
        ) : (
          actions && <div className="fiche__actions">{actions}</div>
        )}
      </div>
      {chiffre && actions && <div className="fiche__actions">{actions}</div>}
    </header>
  );
}
