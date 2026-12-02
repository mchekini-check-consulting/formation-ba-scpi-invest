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

describe('liste déroulante sur mesure', () => {
  it('affiche le choix ; clic : options, choix courant marqué ; clic sur une option', () => {
    render(<Essai />);
    expect(bouton().textContent).toBe('Upéka (UPEK) — BS-2026-000012');
    expect(bouton().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bouton());
    expect(screen.getByRole('option', { name: /Upéka/ }).getAttribute('aria-selected')).toBe(
      'true',
    );
    fireEvent.mouseEnter(screen.getByRole('option', { name: /Comète/ }));
    fireEvent.click(screen.getByRole('option', { name: /Comète/ }));
    expect(bouton().textContent).toBe('Comète (COME) — BS-2026-000014');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('clavier : flèches, Entrée ; Tab et Échap ferment ; autre touche sans effet', () => {
    render(<Essai />);
    fireEvent.keyDown(bouton(), { key: 'x' });
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.keyDown(bouton(), { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.keyDown(bouton(), { key: 'ArrowDown' });
    fireEvent.keyDown(bouton(), { key: 'ArrowDown' });
    fireEvent.keyDown(bouton(), { key: 'x' });
    fireEvent.keyDown(bouton(), { key: 'Enter' });
    expect(bouton().textContent).toBe('TREU — V-2002');
    fireEvent.keyDown(bouton(), { key: 'Enter' });
    fireEvent.keyDown(bouton(), { key: 'ArrowUp' });
    fireEvent.keyDown(bouton(), { key: 'ArrowUp' });
    fireEvent.keyDown(bouton(), { key: 'ArrowUp' });
    fireEvent.keyDown(bouton(), { key: ' ' });
    expect(bouton().textContent).toBe('Comète (COME) — BS-2026-000014');
    fireEvent.keyDown(bouton(), { key: 'ArrowDown' });
    fireEvent.keyDown(bouton(), { key: 'Tab' });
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
