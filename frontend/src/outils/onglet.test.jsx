import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useOnglet } from './onglet.js';

function Ecran({ titre, icone }) {
  useOnglet(titre, icone);
  return null;
}

describe('onglet des outils qui simulent un autre acteur', () => {
  beforeEach(() => {
    document.head.innerHTML = '<link rel="icon" href="/favicon.svg" />';
    document.title = 'SCPI Invest+';
  });
  afterEach(cleanup);

  it('titre « SCPI+ » et icône propre, remis en quittant l’écran', () => {
    const icone = () => document.querySelector('link[rel="icon"]').getAttribute('href');
    const { unmount } = render(<Ecran titre="SCPI+ · Ma banque" icone="/favicon-banque.svg" />);
    expect(document.title).toBe('SCPI+ · Ma banque');
    expect(icone()).toBe('/favicon-banque.svg');
    unmount();
    expect(document.title).toBe('SCPI Invest+');
    expect(icone()).toBe('/favicon.svg');
  });

  it('page sans icône déclarée : seul le titre change', () => {
    document.head.innerHTML = '';
    render(<Ecran titre="SCPI+ · Boîte SCPI" icone="/favicon-scpi.svg" />);
    expect(document.title).toBe('SCPI+ · Boîte SCPI');
  });
});
