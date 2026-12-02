import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import ChoixMois from './ChoixMois.jsx';

afterEach(cleanup);

function Essai({ depart = '' }) {
  const [valeur, setValeur] = useState(depart);
  return (
    <>
      <ChoixMois
        libelle="Du mois"
        valeur={valeur}
        onChange={setValeur}
        aujourdhui={new Date('2026-12-02T10:00:00Z')}
      />
      <p>dehors</p>
    </>
  );
}

const ouvrir = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Choisir le mois : Du mois' }));

describe('champ mois (saisie AAAA-MM ou calendrier mois/année)', () => {
  it('saisie au clavier, avec l’exemple de format ; mal écrit : signalé', () => {
    render(<Essai />);
    const champ = screen.getByLabelText('Du mois');
    expect(champ.getAttribute('placeholder')).toBe('AAAA-MM');
    expect(champ.getAttribute('aria-invalid')).toBe('false');
    fireEvent.change(champ, { target: { value: '2026-13' } });
    expect(champ.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(champ, { target: { value: '2026-03' } });
    expect(champ.getAttribute('aria-invalid')).toBe('false');
  });

  it('calendrier : année en cours sans saisie, changement d’année, choix du mois', () => {
    render(<Essai />);
    ouvrir();
    expect(screen.getByRole('dialog', { name: 'Du mois : mois et année' })).toBeTruthy();
    expect(screen.getByText('2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Année précédente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Année précédente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Année suivante' }));
    fireEvent.click(screen.getByRole('button', { name: 'février 2025' }));
    expect(screen.getByLabelText('Du mois').value).toBe('2025-02');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('calendrier : s’ouvre sur l’année saisie, mois choisi en surbrillance', () => {
    render(<Essai depart="2024-11" />);
    ouvrir();
    expect(screen.getByRole('button', { name: 'novembre 2024' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'mars 2024' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    ouvrir();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sans date du jour fournie : année en cours du poste', () => {
    render(<ChoixMois libelle="Au mois" valeur="" onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choisir le mois : Au mois' }));
    expect(screen.getByText(String(new Date().getFullYear()))).toBeTruthy();
  });

  it('fermé par Échap ou par un clic en dehors', () => {
    render(<Essai />);
    ouvrir();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    ouvrir();
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'a' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.mouseDown(screen.getByText('dehors'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
