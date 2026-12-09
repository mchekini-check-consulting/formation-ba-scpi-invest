// Textes du bloc « Revenus reçus » du portefeuille (US-18, SCPI-266) : revenus réellement
// versés par les SCPI (repris par le « versé » de « Mes indicateurs » et « Mes revenus »,
// dont l'acquis reste estimé).

export const ERREUR_REVENUS_RECUS =
  'Vos revenus reçus ne peuvent pas être affichés pour le moment. Réessayez dans quelques instants.';

const MOIS = new Intl.DateTimeFormat('fr-FR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

// « 2026-10 » -> « oct. 2026 »
export const libelleMois = (aaaamm) => MOIS.format(new Date(`${aaaamm}-01T00:00:00Z`));

// « oct. 2026 – déc. 2026 », ou « déc. 2026 » pour un seul mois
export const libellePeriode = ({ periodeDebut, periodeFin }) =>
  periodeDebut === periodeFin
    ? libelleMois(periodeDebut)
    : `${libelleMois(periodeDebut)} – ${libelleMois(periodeFin)}`;

// « 1 part », « 5 parts »
export const libelleParts = (nombre) => `${nombre} ${nombre > 1 ? 'parts' : 'part'}`;
