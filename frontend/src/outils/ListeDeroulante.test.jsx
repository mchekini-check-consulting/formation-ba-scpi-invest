import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import ListeDeroulante from './ListeDeroulante.jsx';

afterEach(cleanup);

const OPTIONS = [
  { valeur: 'COME', libelle: 'Comète (COME) — BS-2026-000014' },
  { valeur: 'UPEK', libelle: 'Upéka (UPEK) — BS-2026-000012' },
  { valeur: 'TREU', libelle: 'TREU — V-2002' },
];

function Essai() {
  const [valeur, setValeur] = useState('UPEK');
  return (
    <>
      <ListeDeroulante
        libelle="SCPI et ses dossiers"
        valeur={valeur}
        options={OPTIONS}
        onChange={setValeur}
      />
      <p>dehors</p>
    </>
  );
}

const bouton = () => screen.getByRole('button', { name: /SCPI et ses dossiers/ });
const touche = (key) => fireEvent.keyDown(screen.getByRole('listbox'), { key });

describe('liste déroulante sur mesure', () => {
  it('affiche le choix ; clic : options, choix courant marqué ; clic sur une option', () => {
    render(<Essai />);
    expect(bouton().textContent).toBe('Upéka (UPEK) — BS-2026-000012');
    expect(bouton().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bouton());
    expect(document.activeElement).toBe(screen.getByRole('listbox'));
    expect(screen.getByRole('option', { name: /Upéka/ }).getAttribute('aria-selected')).toBe(
      'true',
    );
    fireEvent.mouseMove(screen.getByRole('option', { name: /Comète/ }));
    expect(screen.getByRole('listbox').getAttribute('aria-activedescendant')).toMatch(/option-0$/);
    fireEvent.mouseMove(screen.getByRole('listbox'));
    fireEvent.click(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: /Comète/ }));
    expect(bouton().textContent).toBe('Comète (COME) — BS-2026-000014');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(bouton());
  });

  it('clavier : flèches, Entrée, Espace ; Tab et Échap ferment ; autre touche sans effet', () => {
    render(<Essai />);
    fireEvent.keyDown(bouton(), { key: 'x' });
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.keyDown(bouton(), { key: 'ArrowDown' });
    touche('ArrowDown');
    touche('ArrowDown');
    touche('x');
    touche('Enter');
    expect(bouton().textContent).toBe('TREU — V-2002');
    fireEvent.keyDown(bouton(), { key: 'Enter' });
    touche('ArrowUp');
    touche('ArrowUp');
    touche('ArrowUp');
    touche(' ');
    expect(bouton().textContent).toBe('Comète (COME) — BS-2026-000014');
    fireEvent.keyDown(bouton(), { key: ' ' });
    touche('Tab');
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.click(bouton());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('clic sur le bouton ouvert ou en dehors : fermée', () => {
    render(<Essai />);
    fireEvent.click(bouton());
    fireEvent.click(bouton());
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.click(bouton());
    fireEvent.mouseDown(screen.getByText('dehors'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
