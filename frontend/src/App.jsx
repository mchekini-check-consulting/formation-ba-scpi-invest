// Page d'accueil SCPI Invest+ (SCPI-18 US-01a, SCPI-29 US-01b) : visuel du modèle retenu
// « bleu éditorial » (mockups/accueil.html). Sections dans l'ordre : en-tête, accroche,
// problème, comment ça marche (3 étapes), avantages, offres, FAQ (3 questions), appel à
// l'action final, pied de page. Tous les boutons d'inscription mènent à /inscription
// (le catalogue n'est ouvert qu'après l'inscription) ; session ouverte : « Accéder à mon
// espace » dans l'accroche, sans les autres boutons d'inscription.
// Recette AN-06 : comparateur à 3 SCPI (EMPLACEMENTS, comparaison/calculs.js) ; pas de
// « commission identique » (le cashback varie selon la SCPI) ; pas d'import de relevés.
import './App.css';
import { jeton } from './auth.js';
import { ESPACE, EnTete, Fleche, LienCompte, LienInterne, Logo } from './MiseEnPage.jsx';
import LiensLegaux from './legal/LiensLegaux.jsx';
import LienOutilsPied from './outils/LienOutilsPied.jsx';

const ETAPES = [
  {
    n: '01',
    titre: 'Recherchez',
    texte: 'Filtrez les SCPI selon rendement, stratégie, zone, ticket d’entrée et frais.',
  },
  {
    n: '02',
    titre: 'Comparez',
    texte: 'Jusqu’à 3 SCPI côte à côte, la meilleure valeur mise en avant.',
  },
  {
    n: '03',
    titre: 'Soyez accompagné',
    texte:
      'Gratuitement jusqu’à la souscription, faite directement auprès de la société de gestion.',
  },
];

const ICONE_BOUCLIER = <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />;

// Grille éditoriale : un bloc bleu ciel et un bloc sombre, puis deux cartes
const AVANTAGES = [
  {
    style: 'grand',
    titre: 'Recherche par critères',
    texte:
      'Rendement, stratégie, zone géographique, ticket d’entrée, frais : trouvez les SCPI qui correspondent à votre projet. Le classement dépend uniquement des critères que vous choisissez.',
    icone: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </>
    ),
  },
  {
    style: 'sombre',
    titre: 'Comparateur côte à côte',
    texte:
      'Jusqu’à 3 SCPI sur les mêmes indicateurs, avec les mêmes définitions : la meilleure valeur de chaque ligne est mise en avant.',
    lien: { href: '/indicateurs', texte: 'Voir les définitions des indicateurs' },
    icone: <path d="M12 3v18M5 7h14M5 7l-3 6h6zM19 7l-3 6h6z" />,
  },
  {
    titre: 'Accompagnement gratuit',
    texte: 'Un accompagnement jusqu’à la souscription, sans frais pour vous.',
    icone: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
      </>
    ),
  },
  {
    titre: 'Votre argent reste chez vous',
    texte: 'Aucun fonds ne transite par la plateforme : vous réglez directement la SCPI.',
    icone: ICONE_BOUCLIER,
  },
];

// Offres (SCPI-29) : le prix de Premium n'est pas encore fixé par le métier
const OFFRES = [
  {
    nom: 'Essentiel',
    prix: 'Gratuit',
    inclus: [
      'Recherche et fiches des SCPI partenaires',
      'Comparateur jusqu’à 3 SCPI',
      'Accompagnement jusqu’à la souscription',
    ],
    bouton: { texte: 'Créer mon compte', origine: 'offre-essentiel' },
  },
  {
    nom: 'Premium',
    badge: 'Investisseurs avertis',
    prix: 'Prix à venir',
    inclus: [
      'Toute l’offre Essentiel',
      'Indicateurs avancés (TOF, WALT, report à nouveau)',
      'Accès à l’ensemble du marché',
      'Alertes et exports PDF',
    ],
    bouton: { texte: 'Essayer Premium', origine: 'offre-premium' },
  },
];

const FAQ = [
  {
    q: 'L’accompagnement est-il vraiment gratuit ?',
    r: 'Oui. L’accompagnement ne vous est pas facturé : SCPI INVEST+ est rémunérée par les sociétés de gestion partenaires, sur les frais de souscription déjà prévus par chaque SCPI. Rien ne s’ajoute au prix que vous payez.',
  },
  {
    q: 'Est-ce que je verse mon argent à SCPI INVEST+ ?',
    r: 'Non. Aucun fonds ne transite par la plateforme : vous réglez directement la société de gestion de la SCPI choisie.',
  },
  {
    q: 'Quelles SCPI sont proposées ?',
    r: 'Les SCPI de nos sociétés de gestion partenaires, présentées dans le catalogue sur les mêmes indicateurs, avec les mêmes définitions ; l’offre Premium ouvre l’accès à l’ensemble du marché. Aucune SCPI ne peut payer pour être mieux classée : le classement dépend uniquement des critères que vous choisissez.',
  },
];

const MENU = [
  { href: '#fonctionnement', texte: 'Comment ça marche' },
  { href: '#avantages', texte: 'Avantages' },
  { href: '#offres', texte: 'Offres' },
  { href: '#faq', texte: 'FAQ' },
];

const AVANT = [
  {
    titre: 'Trop de choix, peu de repères',
    texte: 'Comparer rendement, frais et stratégie demande des heures de lecture.',
    icone: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4M8 11h6" />
      </>
    ),
  },
  {
    titre: 'Seul face à la décision',
    texte: 'Personne pour vous aider à choisir la SCPI adaptée à votre projet.',
    icone: (
      <>
        <path d="M12 3l9 16H3z" />
        <path d="M12 10v4M12 17v.5" />
      </>
    ),
  },
];

const CHIFFRES = [
  { valeur: '3', texte: 'SCPI comparées côte à côte' },
  { valeur: '37', texte: 'indicateurs définis simplement' },
  { valeur: '0 €', texte: 'ne transite par la plateforme' },
];

const SANTE = [
  { critere: 'Endettement', etat: 'ok', texte: 'Solide' },
  { critere: 'Réserves', etat: 'ok', texte: 'Solide' },
  { critere: 'Parts en attente', etat: 'alerte', texte: 'À surveiller' },
];

function Coche() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function Icone({ children }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

// Panneau sombre « santé des SCPI », posé sur la photo de fond du héros
function Sante() {
  return (
    <div className="heros__sante">
      <span className="etiquette">Santé des SCPI</span>
      <p className="heros__sante-titre">Solide ou à surveiller, en un coup d’œil.</p>
      <ul className="sante">
        {SANTE.map((l) => (
          <li key={l.critere} className="sante__ligne">
            {l.critere} <span className={`feu feu--${l.etat}`}>{l.texte}</span>
          </li>
        ))}
      </ul>
      <div className="heros__sante-bas">
        <p className="mini">
          <span className="mini__icone">
            <Icone>{ICONE_BOUCLIER}</Icone>
          </span>
          Vous réglez directement la SCPI.
        </p>
      </div>
    </div>
  );
}

// Bouton d'inscription (origine : nom unique de la transition dans la page)
function Inscription({ origine, className, fleche = false, children }) {
  return (
    <LienCompte vers="inscription" origine={origine} className={className} fleche={fleche}>
      {children}
    </LienCompte>
  );
}

function App() {
  const connecte = Boolean(jeton());
  return (
    <div className="cadre accueil">
      <EnTete menu={MENU} />

      <main>
        {/* Héros : photo de l'immeuble en fond, texte à gauche, santé des SCPI à droite */}
        <section className="panneau heros">
          <div className="heros__fond" aria-hidden="true">
            <div className="heros__bloc" />
          </div>
          <div className="heros__grille">
            <div>
              <p className="surtitre">La plateforme des investisseurs en SCPI</p>
              <h1 className="titre">
                Choisissez vos SCPI <em>en confiance.</em>
              </h1>
              <p className="heros__chapeau">
                Comparez les SCPI selon vos critères et faites-vous accompagner jusqu’à la
                souscription.
              </p>
              <div className="heros__cta">
                {connecte ? (
                  <LienInterne to={ESPACE} className="btn btn--bleu btn--lg">
                    <span>Accéder à mon espace</span>
                    <Fleche />
                  </LienInterne>
                ) : (
                  <>
                    <Inscription
                      origine="heros-inscription"
                      className="btn btn--bleu btn--lg"
                      fleche
                    >
                      Créer mon compte gratuit
                    </Inscription>
                    <Inscription origine="heros-explorer" className="btn btn--contour btn--lg">
                      Explorer les SCPI
                    </Inscription>
                  </>
                )}
              </div>
              <ul className="heros__notes">
                <li>
                  <Coche />
                  Sans engagement
                </li>
                <li>
                  <Coche />
                  Accompagnement gratuit
                </li>
                <li>
                  <Coche />
                  Aucun fonds ne transite par la plateforme
                </li>
              </ul>
            </div>
            <Sante />
          </div>
        </section>

        <ul className="chiffres">
          {CHIFFRES.map((c) => (
            <li key={c.valeur} className="chiffre">
              <strong>{c.valeur}</strong>
              <span>{c.texte}</span>
            </li>
          ))}
        </ul>

        <section id="probleme" className="section section--probleme">
          <div className="intro">
            <h2 className="titre-section">
              Investir en SCPI ne devrait pas être <em>un casse-tête.</em>
            </h2>
            <p>
              Des centaines de SCPI, des indicateurs difficiles à comparer… SCPI INVEST+ remet de la
              clarté à chaque étape.
            </p>
          </div>
          <div className="avant">
            {AVANT.map((a) => (
              <div key={a.titre} className="carte">
                <div className="carte__haut">
                  <span className="carte__icone">
                    <Icone>{a.icone}</Icone>
                  </span>
                  <span className="carte__avant">Avant</span>
                </div>
                <h3>{a.titre}</h3>
                <p>{a.texte}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="fonctionnement" className="etapes-bloc">
          <p className="surtitre">Comment ça marche</p>
          <h2 className="titre-section">
            De la recherche à la souscription, <em>en 3 étapes</em>
          </h2>
          <ol className="etapes">
            {ETAPES.map((e, i) => (
              <li key={e.n} className="etape">
                <span className="etape__n" aria-hidden="true">
                  {e.n}
                </span>
                <div className="etape__trait">
                  <i style={{ width: `${((i + 1) / ETAPES.length) * 100}%` }} />
                </div>
                <h3>{e.titre}</h3>
                <p>{e.texte}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="avantages" className="section panneau section--avantages">
          <p className="surtitre">Avantages</p>
          <h2 className="titre-section">
            Pourquoi choisir <em>SCPI INVEST+</em>
          </h2>
          <div className="avantages">
            {AVANTAGES.map((a) => (
              <div key={a.titre} className={a.style ? `avantage avantage--${a.style}` : 'avantage'}>
                <span className="avantage__icone">
                  <Icone>{a.icone}</Icone>
                </span>
                <h3>{a.titre}</h3>
                <p>{a.texte}</p>
                {a.lien && (
                  <a href={a.lien.href} className="avantage__lien">
                    {a.lien.texte} →
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>

        <section id="offres" className="section section--offres">
          <p className="surtitre">Offres</p>
          <h2 className="titre-section">
            Une offre pour <em>chaque investisseur</em>
          </h2>
          <div className="offres">
            {OFFRES.map((o) => (
              <div key={o.nom} className={o.badge ? 'offre offre--premium' : 'offre'}>
                <div className="offre__haut">
                  <h3>{o.nom}</h3>
                  {o.badge && <span className="offre__badge">{o.badge}</span>}
                </div>
                <p className="offre__prix">{o.prix}</p>
                <ul className="offre__inclus">
                  {o.inclus.map((ligne) => (
                    <li key={ligne}>
                      <Coche />
                      {ligne}
                    </li>
                  ))}
                </ul>
                {!connecte && (
                  <Inscription
                    origine={o.bouton.origine}
                    className={o.badge ? 'btn btn--bleu' : 'btn btn--sombre'}
                  >
                    {o.bouton.texte}
                  </Inscription>
                )}
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="section section--faq">
          <div className="faq">
            <div className="faq__titre">
              <p className="surtitre">FAQ</p>
              <h2 className="titre-section">
                Questions <em>fréquentes</em>
              </h2>
            </div>
            <div>
              {FAQ.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {!connecte && (
          <section id="cta-final" className="panneau cta-final">
            <h2 className="titre-section">
              Prêt à investir <em>plus sereinement ?</em>
            </h2>
            <p>Créez votre compte en 2 minutes.</p>
            <Inscription origine="cta-final-inscription" className="btn btn--bleu btn--lg" fleche>
              Créer mon compte
            </Inscription>
          </section>
        )}
      </main>

      <footer className="pied">
        <div className="pied__haut">
          <span className="logo">
            <Logo clair />
          </span>
          <LiensLegaux />
          {/* Outil de test de l'import du catalogue : dev et poste uniquement */}
          <LienOutilsPied />
        </div>
        <p className="pied__mention">
          Les SCPI sont des placements immobiliers à long terme, présentant un risque de perte en
          capital, sans garantie de rendement ni de liquidité. Les performances passées ne préjugent
          pas des performances futures.
        </p>
        <p className="pied__mention">
          SCPI INVEST+ exerce son activité avec son partenaire agréé, Marc Delorme, conseiller en
          investissements financiers (CIF), immatriculé à l’ORIAS sous le numéro 08066027
          (www.orias.fr) et adhérent de l’AFCP, association agréée par l’Autorité des marchés
          financiers (AMF).
        </p>
      </footer>
    </div>
  );
}

export default App;
