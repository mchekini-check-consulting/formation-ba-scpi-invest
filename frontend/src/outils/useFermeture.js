import { useEffect } from 'react';

// Ferme une fenêtre ouverte (liste, calendrier) sur un clic en dehors de `ref` ou sur Échap
export function useFermeture(ref, ouvert, fermer) {
  useEffect(() => {
    if (!ouvert) return undefined;
    const clic = (e) => {
      if (ref.current && !ref.current.contains(e.target)) fermer();
    };
    const touche = (e) => {
      if (e.key === 'Escape') fermer();
    };
    document.addEventListener('mousedown', clic);
    document.addEventListener('keydown', touche);
    return () => {
      document.removeEventListener('mousedown', clic);
      document.removeEventListener('keydown', touche);
    };
  }, [ref, ouvert, fermer]);
}
