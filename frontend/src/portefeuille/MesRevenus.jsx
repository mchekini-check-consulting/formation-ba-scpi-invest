// Bloc « Mes revenus » du portefeuille (US-23, SCPI-270), maquette 2 validée par le BA : sous
// « Mes investissements », la période affichée, 4 chiffres clés (total acquis, total versé
// brut, total versé net, reste à verser) puis deux graphes côte à côte :
//   « Versé chaque mois, brut et net » : barres groupées versé brut / versé net / acquis ;
//   « Cumul des revenus » : aires superposées des cumuls acquis / versé / versé net.
// Calcul : revenus.js (modèle C). Le versé vient des revenus réellement reçus (US-18), l'acquis
// et le net sont des estimations, libellées « estimé » (décision du référent, 09/12/2026).
// Les filtres US-24 s'appliquent (SCPI et dossiers retenus, période d'affichage des revenus).
// Net : part nette de l'estimation fiscale (null : inconnu, le net n'est alors pas affiché).
// Revenus reçus inconnus (versements null : chargement, erreur) : le versé n'est pas affiché.
// Le détail d'un mois s'affiche au survol.
import { useId } from 'react';
import { Icone } from '../investir/Elements.jsx';
import { formaterEuros, NON_COMMUNIQUE } from '../utils/format.js';
import { AUCUN_REVENU, moisCourt, moisLong, revenusParMois } from './revenus.js';
import './revenus.css';

const BLEU = ['#3d6ef0', '#9bb4f7'];
const NUIT = ['#193071', '#5468a8'];
const TURQUOISE = ['#14b8a6', '#7fe3d6'];
const DEGRADES = { bleu: BLEU, nuit: NUIT, turquoise: TURQUOISE };

const SERIES_MOIS = [
  { cle: 'verse', libelle: 'Versé brut', degrade: 'bleu', couleur: BLEU[0], verse: true },
  {
    cle: 'verseNet',
    libelle: 'Versé net estimé',
    degrade: 'nuit',
    couleur: NUIT[0],
    verse: true,
    net: true,
  },
  { cle: 'acquis', libelle: 'Acquis estimé', degrade: 'turquoise', couleur: TURQUOISE[0] },
];
const SERIES_CUMUL = [
  {
    cle: 'cumulAcquis',
    libelle: 'Cumul acquis estimé',
    degrade: 'turquoise',
    couleur: TURQUOISE[0],
  },
  { cle: 'cumulVerse', libelle: 'Cumul versé', degrade: 'bleu', couleur: BLEU[0], verse: true },
  {
    cle: 'cumulVerseNet',
    libelle: 'Cumul versé net estimé',
    degrade: 'nuit',
    couleur: NUIT[0],
    verse: true,
    net: true,
  },
];

// « de novembre 2025 », « d’avril 2026 », « d’août 2026 », « d’octobre 2026 »
const depuisMois = (code) => {
  const libelle = moisLong(code);
  return /^[aeiou]/.test(libelle) ? `d’${libelle}` : `de ${libelle}`;
};

const eurosCourts = (v) => `${Math.round(v).toLocaleString('fr-FR')} €`;

// ---- Cadre SVG commun : grille légère, axe des mois, axe des euros
const L = 560;
const H = 220;
const MARGE = { haut: 12, droite: 8, bas: 24, gauche: 50 };

// Graduations de l'axe des euros : au plus 4 intervalles d'un pas « rond »
function graduations(max) {
  const pas =
    [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 25000, 50000].find(
      (p) => max / p <= 4,
    ) ?? 10 ** Math.ceil(Math.log10(max / 4));
  const valeurs = [];
  for (let v = 0; v <= max + pas - 1e-9; v += pas) valeurs.push(v);
  return valeurs;
}

function Degrades({ id }) {
  return (
    <defs>
      {Object.entries(DEGRADES).map(([cle, [a, b]]) => (
        <linearGradient key={cle} id={`${id}-${cle}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      ))}
      {Object.entries(DEGRADES).map(([cle, [a]]) => (
        <linearGradient key={cle} id={`${id}-aire-${cle}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a} stopOpacity={0.35} />
          <stop offset="1" stopColor={a} stopOpacity={0.02} />
        </linearGradient>
      ))}
    </defs>
  );
}

// Le titre du graphe est lu par les lecteurs d'écran ; le détail de chaque mois est au survol
function Cadre({ id, titre, mois, series, children }) {
  const max = Math.max(...mois.flatMap((m) => series.map((s) => m[s.cle])), 1);
  const echelle = graduations(max);
  const haut = echelle.at(-1);
  const y = (v) => MARGE.haut + (H - MARGE.haut - MARGE.bas) * (1 - v / haut);
  const largeur = (L - MARGE.gauche - MARGE.droite) / mois.length;
  const x = (i) => MARGE.gauche + largeur * (i + 0.5);
  // Un mois sur deux (ou moins) sous l'axe quand ils sont nombreux
  const pasMois = Math.ceil(mois.length / 12);
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="revenus__svg" role="img" aria-label={titre}>
      <Degrades id={id} />
      {echelle.map((v) => (
        <g key={v}>
          <line
            x1={MARGE.gauche}
            x2={L - MARGE.droite}
            y1={y(v)}
            y2={y(v)}
            stroke={v === 0 ? '#e3ddd1' : '#f1ede5'}
          />
          <text x={MARGE.gauche - 8} y={y(v) + 4} textAnchor="end" className="revenus__axe">
            {eurosCourts(v)}
          </text>
        </g>
      ))}
      {mois.map(
        (m, i) =>
          i % pasMois === 0 && (
            <text key={m.mois} x={x(i)} y={H - 6} textAnchor="middle" className="revenus__axe">
              {moisCourt(m.mois)}
            </text>
          ),
      )}
      {children({ x, y, largeur })}
      {mois.map((m, i) => (
        <rect
          key={m.mois}
          x={x(i) - largeur / 2}
          y={MARGE.haut}
          width={largeur}
          height={y(0) - MARGE.haut}
          fill="transparent"
        >
          <title>{`${moisLong(m.mois)} : ${series.map((s) => `${s.libelle.toLowerCase()} ${formaterEuros(m[s.cle])}`).join(', ')}`}</title>
        </rect>
      ))}
    </svg>
  );
}

const trace = (points) =>
  points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');

// Barre aux coins du haut arrondis, posée sur l'axe
function Barre({ x, haut, bas, largeur, fill }) {
  const h = bas - haut;
  if (h <= 0) return null;
  const r = Math.min(5, largeur / 2, h);
  const d = `M${x},${bas} V${haut + r} Q${x},${haut} ${x + r},${haut} H${x + largeur - r} Q${x + largeur},${haut} ${x + largeur},${haut + r} V${bas} Z`;
  return <path d={d} fill={fill} />;
}

function BarresGroupees({ id, mois, series }) {
  return (
    <Cadre id={id} titre="Versé chaque mois, brut et net" mois={mois} series={series}>
      {({ x, y, largeur }) => {
        const l = Math.min(14, (largeur * 0.7) / series.length);
        return mois.map((m, i) => (
          <g key={m.mois}>
            {series.map((s, k) => (
              <Barre
                key={s.cle}
                x={x(i) - (l * series.length) / 2 + k * l + k}
                haut={y(m[s.cle])}
                bas={y(0)}
                largeur={l}
                fill={`url(#${id}-${s.degrade})`}
              />
            ))}
          </g>
        ));
      }}
    </Cadre>
  );
}

function Aires({ id, mois, series }) {
  return (
    <Cadre id={id} titre="Cumul des revenus" mois={mois} series={series}>
      {({ x, y }) =>
        series.map((s) => {
          const points = mois.map((m, i) => [x(i), y(m[s.cle])]);
          return (
            <g key={s.cle}>
              <path
                d={`${trace(points)} L${points.at(-1)[0]},${y(0)} L${points[0][0]},${y(0)} Z`}
                fill={`url(#${id}-aire-${s.degrade})`}
              />
              <path
                d={trace(points)}
                fill="none"
                stroke={s.couleur}
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            </g>
          );
        })
      }
    </Cadre>
  );
}

// ---- Habillage
function Legende({ series, trait = false }) {
  return (
    <ul className="revenus__legende" aria-hidden="true">
      {series.map((s) => (
        <li key={s.cle}>
          <span
            className={trait ? 'revenus__trait' : 'revenus__point'}
            style={{ background: s.couleur }}
          />
          {s.libelle}
        </li>
      ))}
    </ul>
  );
}

function Carte({ titre, chiffre, detail, children }) {
  return (
    <article className="revenus__carte">
      <div className="revenus__haut">
        <h3>{titre}</h3>
        <p className="revenus__cle">
          <strong>{chiffre}</strong> <span>{detail}</span>
        </p>
      </div>
      {children}
    </article>
  );
}

function Chiffre({ icone, ton, libelle, valeur }) {
  return (
    <li className="portefeuille__chiffre">
      <span className={`portefeuille__tuile portefeuille__tuile--${ton}`} aria-hidden="true">
        <Icone nom={icone} />
      </span>
      <span className="portefeuille__chiffre-texte">
        <span>{libelle}</span>
        <strong>{valeur}</strong>
      </span>
    </li>
  );
}

export default function MesRevenus({ scpis, versements, aujourdHui, periode, partNette = null }) {
  const id = `revenus-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const { mois } = revenusParMois(scpis, versements, aujourdHui, periode, partNette);
  const avecVerse = versements !== null;
  const avecNet = avecVerse && partNette !== null;
  if (mois.length === 0) {
    return (
      <section className="revenus" aria-labelledby={`${id}-titre`}>
        <h2 id={`${id}-titre`} className="portefeuille__titre-bloc">
          Mes revenus
        </h2>
        <p className="compte__texte" role="status">
          {AUCUN_REVENU}
        </p>
      </section>
    );
  }
  const fin = mois.at(-1);
  const net = (cle) => (avecNet ? formaterEuros(fin[cle]) : NON_COMMUNIQUE);
  const affichee = (s) => (avecVerse || !s.verse) && (avecNet || !s.net);
  const seriesMois = SERIES_MOIS.filter(affichee);
  const seriesCumul = SERIES_CUMUL.filter(affichee);
  // formaterEuros(null) : « Non communiqué » (revenus reçus inconnus)
  const reste = avecVerse ? Math.max(0, fin.cumulAcquis - fin.cumulVerse) : null;
  return (
    <section className="revenus" aria-labelledby={`${id}-titre`}>
      <h2 id={`${id}-titre`} className="portefeuille__titre-bloc">
        Mes revenus · {depuisMois(mois[0].mois)} à {moisLong(fin.mois)}
      </h2>
      <ul className="portefeuille__scpi revenus__chiffres" aria-label="Totaux de la période">
        <Chiffre
          icone="horloge"
          ton="turquoise"
          libelle="Total acquis estimé"
          valeur={formaterEuros(fin.cumulAcquis)}
        />
        <Chiffre
          icone="minimum"
          ton="violet"
          libelle="Total versé brut"
          valeur={formaterEuros(fin.cumulVerse)}
        />
        <Chiffre
          icone="pleine_propriete"
          ton="rose"
          libelle="Total versé net estimé"
          valeur={net('cumulVerseNet')}
        />
        <Chiffre
          icone="dossier"
          ton="orange"
          libelle="Reste à verser estimé"
          valeur={formaterEuros(reste)}
        />
      </ul>
      <div className="revenus__graphes">
        <Carte
          titre="Versé chaque mois, brut et net"
          chiffre={formaterEuros(fin.cumulVerse)}
          detail="versés sur la période"
        >
          <Legende series={seriesMois} />
          <BarresGroupees id={`${id}-mois`} mois={mois} series={seriesMois} />
        </Carte>
        <Carte
          titre="Cumul des revenus"
          chiffre={formaterEuros(fin.cumulVerse)}
          detail={avecNet ? `dont ${formaterEuros(fin.cumulVerseNet)} net estimé` : 'versés'}
        >
          <Legende series={seriesCumul} trait />
          <Aires id={`${id}-cumul`} mois={mois} series={seriesCumul} />
        </Carte>
      </div>
    </section>
  );
}
