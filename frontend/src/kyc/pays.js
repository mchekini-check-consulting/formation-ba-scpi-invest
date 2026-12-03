// Pays proposés dans les listes du KYC : codes ISO 3166-1 des pays et territoires habités
// (paquet flag-icons, qui fournit aussi les drapeaux en SVG), noms en français donnés par
// le navigateur (Intl.DisplayNames), triés par ordre alphabétique. Nationalité : NATIONALITES.
const CODES = [
  'af',
  'ax',
  'al',
  'dz',
  'as',
  'ad',
  'ao',
  'ai',
  'ag',
  'ar',
  'am',
  'aw',
  'au',
  'at',
  'az',
  'bs',
  'bh',
  'bd',
  'bb',
  'by',
  'be',
  'bz',
  'bj',
  'bm',
  'bt',
  'bo',
  'bq',
  'ba',
  'bw',
  'br',
  'bn',
  'bg',
  'bf',
  'bi',
  'cv',
  'kh',
  'cm',
  'ca',
  'ky',
  'cf',
  'td',
  'cl',
  'cn',
  'cx',
  'cc',
  'co',
  'km',
  'ck',
  'cr',
  'hr',
  'cu',
  'cw',
  'cy',
  'cz',
  'ci',
  'cd',
  'dk',
  'dj',
  'dm',
  'do',
  'ec',
  'eg',
  'sv',
  'gq',
  'er',
  'ee',
  'sz',
  'et',
  'fk',
  'fo',
  'fm',
  'fj',
  'fi',
  'fr',
  'gf',
  'pf',
  'ga',
  'gm',
  'ge',
  'de',
  'gh',
  'gi',
  'gr',
  'gl',
  'gd',
  'gp',
  'gu',
  'gt',
  'gg',
  'gn',
  'gw',
  'gy',
  'ht',
  'va',
  'hn',
  'hk',
  'hu',
  'is',
  'in',
  'id',
  'ir',
  'iq',
  'ie',
  'im',
  'il',
  'it',
  'jm',
  'jp',
  'je',
  'jo',
  'kz',
  'ke',
  'ki',
  'kw',
  'kg',
  'la',
  'lv',
  'lb',
  'ls',
  'lr',
  'ly',
  'li',
  'lt',
  'lu',
  'mo',
  'mg',
  'mw',
  'my',
  'mv',
  'ml',
  'mt',
  'mh',
  'mq',
  'mr',
  'mu',
  'yt',
  'mx',
  'md',
  'mc',
  'mn',
  'me',
  'ms',
  'ma',
  'mz',
  'mm',
  'na',
  'nr',
  'np',
  'nl',
  'nc',
  'nz',
  'ni',
  'ne',
  'ng',
  'nu',
  'nf',
  'kp',
  'mk',
  'mp',
  'no',
  'om',
  'pk',
  'pw',
  'pa',
  'pg',
  'py',
  'pe',
  'ph',
  'pn',
  'pl',
  'pt',
  'pr',
  'qa',
  'cg',
  'ro',
  'ru',
  'rw',
  're',
  'bl',
  'sh',
  'kn',
  'lc',
  'mf',
  'pm',
  'vc',
  'ws',
  'sm',
  'st',
  'sa',
  'sn',
  'rs',
  'sc',
  'sl',
  'sg',
  'sx',
  'sk',
  'si',
  'sb',
  'so',
  'za',
  'kr',
  'ss',
  'es',
  'lk',
  'ps',
  'sd',
  'sr',
  'sj',
  'se',
  'ch',
  'sy',
  'tw',
  'tj',
  'tz',
  'th',
  'tl',
  'tg',
  'tk',
  'to',
  'tt',
  'tn',
  'tm',
  'tc',
  'tv',
  'tr',
  'ug',
  'ua',
  'ae',
  'gb',
  'us',
  'uy',
  'uz',
  'vu',
  've',
  'vn',
  'vg',
  'vi',
  'wf',
  'eh',
  'ye',
  'zm',
  'zw',
];

const noms = new Intl.DisplayNames(['fr'], { type: 'region' });

export const PAYS = CODES.map((code) => ({ code, nom: noms.of(code.toUpperCase()) })).sort((a, b) =>
  a.nom.localeCompare(b.nom, 'fr'),
);

// AN-24 : la nationalité est celle d'un État souverain. Territoires et dépendances retirés
// de la liste des nationalités (leurs habitants ont la nationalité de l'État dont ils
// dépendent : Guyane française -> France), gardés dans PAYS (lieu, adresse, indicatifs).
// Hong Kong et Macao : régions administratives de la Chine (nationalité chinoise), retirées.
// Gardés bien que non membres de l'ONU : Vatican, Palestine et Taïwan (État reconnu ou
// passeport propre). 196 nationalités = 193 États membres de l'ONU + ces 3.
export const TERRITOIRES = new Set([
  ...['gf', 'pf', 'gp', 'mq', 'yt', 're', 'nc', 'pm', 'wf', 'bl', 'mf'], // France
  ...['ai', 'bm', 'ky', 'fk', 'gi', 'gg', 'im', 'je', 'ms', 'pn', 'sh', 'tc', 'vg'], // R.-U.
  ...['as', 'gu', 'mp', 'pr', 'vi'], // États-Unis
  ...['aw', 'bq', 'cw', 'sx'], // Pays-Bas
  ...['fo', 'gl'], // Danemark
  ...['cx', 'cc', 'nf'], // Australie
  ...['ck', 'nu', 'tk'], // Nouvelle-Zélande
  ...['hk', 'mo'], // Chine
  'ax', // Finlande
  'sj', // Norvège
  'eh', // Sahara occidental : territoire non autonome
]);

export const NATIONALITES = PAYS.filter((p) => !TERRITOIRES.has(p.code));

// Texte sans accents ni majuscules, pour la recherche (« etats » trouve « États-Unis »)
export function normaliser(texte) {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// liste : PAYS (par défaut) ou NATIONALITES
export function paysParNom(nom, liste = PAYS) {
  const cherche = normaliser(nom ?? '');
  return liste.find((p) => normaliser(p.nom) === cherche) ?? null;
}

// Texte tapé qui n'est pas un pays de la liste : refusé (AN-44)
export const MESSAGE_PAYS_INCONNU = 'Choisissez un pays dans la liste';

// Pays dont le nom contient le texte saisi : le nom tapé en entier d'abord, puis ceux qui
// commencent par ce texte, puis les autres (Entrée choisit le premier)
export function filtrerPays(texte, liste = PAYS) {
  const cherche = normaliser(texte);
  if (!cherche) return liste;
  const trouves = liste.filter((p) => normaliser(p.nom).includes(cherche));
  const rang = (p) => {
    const nom = normaliser(p.nom);
    if (nom === cherche) return 0;
    return nom.startsWith(cherche) ? 1 : 2;
  };
  return trouves.sort((a, b) => rang(a) - rang(b));
}
