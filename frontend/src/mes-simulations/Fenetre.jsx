// Fenêtre (modale) des simulations enregistrées : « Enregistrer la simulation » (écran
// Simuler) et « Renommer » (écran Mes simulations). Même présentation que la fenêtre de
// confirmation (navigation/confirmation.css) : voile sombre, fenêtre centrée. Échap, la
// croix ou un clic à côté la referment ; le focus démarre sur le premier champ et revient
// ensuite sur le bouton qui l'a ouverte.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import '../navigation/confirmation.css';
import './mes-simulations.css';

export default function Fenetre({ titre, fermer, retour, children }) {
  const idTitre = useId();
  const fenetre = useRef(null);

  useEffect(() => {
    const declencheur = retour?.current;
    fenetre.current?.querySelector('input, textarea')?.focus();
    return () => declencheur?.focus();
  }, [retour]);

  return createPortal(
    <div
      className="confirmation"
      role="presentation"
      onMouseDown={(evenement) => evenement.target === evenement.currentTarget && fermer()}
      onKeyDown={(evenement) => evenement.key === 'Escape' && fermer()}
    >
      <div
        ref={fenetre}
        className="confirmation__fenetre fenetre-simulation"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitre}
      >
        <div className="fenetre-simulation__entete">
          <h2 id={idTitre} className="confirmation__titre">
            {titre}
          </h2>
          <button
            type="button"
            className="fenetre-simulation__fermer"
            aria-label="Fermer"
            onClick={fermer}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
