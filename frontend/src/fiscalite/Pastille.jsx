// Pastille colorée devant un titre de bloc de l'écran « Mes informations fiscales »
// (maquette BA) : icône à traits sur un dégradé. Décorative : aria-hidden.
// ton : bleu, violet, turquoise (couleurs dans fiscalite.css)
export default function Pastille({ ton, children }) {
  return (
    <span className={`fiscalite__pastille fiscalite__pastille--${ton}`} aria-hidden="true">
      <svg viewBox="0 0 24 24">{children}</svg>
    </span>
  );
}
