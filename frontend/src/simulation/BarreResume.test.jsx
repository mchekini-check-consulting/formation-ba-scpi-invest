import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BarreResume from './BarreResume.jsx';
import { phraseExclusions } from './calculs.js';

const espaces = (texte) => texte.replace(/\s/g, ' ');

// IntersectionObserver simulé : le test décide si le bloc Résultat est visible
let signaler;
let optionsRecues;
const deconnecter = vi.fn();
function simulerObservateur() {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(rappel, options) {
        this.options = options;
        optionsRecues = options;
        signaler = (visible) => act(() => rappel([{ isIntersecting: visible }]));
      }
      observe() {}
      disconnect = deconnecter;
    },
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function afficher(props = {}) {
  const zone = { current: document.createElement('section') };
  zone.current.scrollIntoView = vi.fn();
  const rendu = render(
    <BarreResume
      zone={zone}
      montant={25000}
      net={812.5}
      brut={1100}
      impotIndisponible={false}
      exclues={0}
      {...props}
    />,
  );
  return { zone, ...rendu };
}

const barre = () => screen.queryByRole('complementary', { name: 'Résumé de la simulation' });

describe('BarreResume (retours utilisateurs : Résultat en bas de page)', () => {
  it('Résultat hors de l’écran : barre avec montant, revenus après impôt et bouton', () => {
    simulerObservateur();
    const { zone } = afficher();
    signaler(false);
    // Résultat « vu » seulement une fois monté dans les 60 % du haut de l'écran
    expect(optionsRecues).toEqual({ rootMargin: '0px 0px -40% 0px' });
    expect(espaces(barre().textContent)).toContain('Montant investi25 000 €');
    expect(espaces(barre().textContent)).toContain('Revenus après impôt812,50 €/an');
    expect(screen.queryByText(/non prise/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    expect(zone.current.scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    });
  });

  it('Résultat visible : barre masquée ; arrêt du suivi en quittant l’écran', () => {
    simulerObservateur();
    const { unmount } = afficher();
    signaler(false);
    expect(barre()).not.toBeNull();
    signaler(true);
    expect(barre()).toBeNull();
    unmount();
    expect(deconnecter).toHaveBeenCalled();
  });

  it('SCPI non prises en compte, accord en nombre', () => {
    simulerObservateur();
    const { rerender, zone } = afficher({ exclues: 1 });
    signaler(false);
    expect(screen.getByText('1 SCPI non prise en compte')).toBeDefined();
    rerender(<BarreResume zone={zone} montant={0} net={null} brut={0} exclues={2} />);
    expect(screen.getByText('2 SCPI non prises en compte')).toBeDefined();
  });

  it('impôt pas encore connu : « … » ; impôt indisponible : revenus bruts', () => {
    simulerObservateur();
    const { rerender, zone } = afficher({ net: null });
    signaler(false);
    expect(espaces(barre().textContent)).toContain('Revenus après impôt…');
    rerender(
      <BarreResume
        zone={zone}
        montant={25000}
        net={null}
        brut={1100}
        impotIndisponible
        exclues={0}
      />,
    );
    expect(espaces(barre().textContent)).toContain('Revenus bruts1 100,00 €/an');
  });

  it('sans IntersectionObserver (navigateur ancien) : pas de barre', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    afficher();
    expect(barre()).toBeNull();
  });
});

describe('phraseExclusions', () => {
  it('accorde la phrase de l’encadré du Résultat', () => {
    expect(phraseExclusions(1, 3)).toBe('1 SCPI sur 3 n’est pas prise en compte');
    expect(phraseExclusions(2, 3)).toBe('2 SCPI sur 3 ne sont pas prises en compte');
  });
});
