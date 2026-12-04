// Écran de test « Boîte de réception de la SCPI » (dev et poste uniquement, maquette
// « B · Boîte de réception ») : les messages que SCPI Invest publie vers la SCPI partenaire
// (topic scpi.souscription.dossier.v1, US-12), tels que la société de gestion simulée
// (backend societe-gestion) les lit dans Kafka. « Accusé de réception » (US-13) renvoie
// l'accusé à SCPI Invest ; « Accepter » et « Refuser » (US-14) lui envoient la décision
// (AN-46 : seulement après l'accusé de réception, et refus avec un motif obligatoire).
// Chacun a deux variantes pour tester les règles C3 :
// doublon, message invalide.
// US-18 : mandats de versement programmé reçus et boutons de prélèvement (MandatsScpi.jsx),
// versement des revenus aux placements (RevenusScpi.jsx).
// Les messages contiennent le KYC : identité, coordonnées et email masqués par défaut.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { EnTete, LienInterne } from '../MiseEnPage.jsx';
import { useOnglet } from './onglet.js';
import {
  antidaterDossier,
  date,
  envoyerAccuse,
  envoyerDecision,
  envoyerPrelevement,
  envoyerRevenus,
  euros,
  lireMessages,
  MASQUE,
  masquer,
  remettreAZero,
} from './boiteScpi.js';
import { outilsDeTestVisibles } from './environnement.js';
import MandatsScpi from './MandatsScpi.jsx';
import RevenusScpi from './RevenusScpi.jsx';
import './boite-scpi.css';
import './outils.css';

const TYPES = {
  PLEINE_PROPRIETE: 'Pleine propriété',
  NUE_PROPRIETE: 'Nue-propriété',
  USUFRUIT: 'Usufruit',
};
const LIBELLES = {
  email: 'Email',
  civilite: 'Civilité',
  nom: 'Nom',
  prenom: 'Prénom',
  nomNaissance: 'Nom de naissance',
  dateNaissance: 'Né(e) le',
  lieuNaissance: 'À',
  nationalite: 'Nationalité',
  adresse: 'Adresse',
  codePostal: 'Code postal',
  ville: 'Ville',
  pays: 'Pays',
  telephone: 'Téléphone',
  indicatif: 'Indicatif',
  situationFamiliale: 'Situation',
  profession: 'Profession',
  categorie: 'Catégorie',
  secteur: 'Secteur',
  origineFonds: 'Origine des fonds',
  ppe: 'PPE',
  residenceFiscale: 'Résidence fiscale',
  usPerson: 'US person',
};
const cle = (m) => `${m.partition}-${m.offset}`;

export default function BoiteScpi({
  lire = lireMessages,
  envoyer = envoyerAccuse,
  decider = envoyerDecision,
  prelever = envoyerPrelevement,
  verser = envoyerRevenus,
  antidater = antidaterDossier,
  remettre = remettreAZero,
  visible = outilsDeTestVisibles(),
}) {
  useOnglet('SCPI+ · Boîte SCPI', '/favicon-scpi.svg');

  return (
    <div className="cadre outils boite-scpi">
      <EnTete actions={false} />
      {visible ? (
        <Boite
          lire={lire}
          envoyer={envoyer}
          decider={decider}
          prelever={prelever}
          verser={verser}
          antidater={antidater}
          remettre={remettre}
        />
      ) : (
        <section className="outils__ferme">
          <h1 className="titre-section">Outil indisponible dans cet environnement</h1>
          <p>La boîte de réception de la SCPI n’est ouverte qu’en dev et sur le poste.</p>
          <LienInterne to="/" className="btn btn--sombre">
            Retour à l’accueil
          </LienInterne>
        </section>
      )}
    </div>
  );
}

// Maquette A (choix du BA, 02/12/2026) : menu par sujet à gauche (dossiers, virements,
// mandats, revenus, avec leurs compteurs ; état de Kafka ; remise à zéro), contenu à droite.
const SECTIONS = [
  ['dossiers', 'Dossiers reçus'],
  ['virements', 'Virements reçus'],
  ['mandats', 'Mandats'],
  ['revenus', 'Revenus'],
];

// Filtres de la liste des dossiers, selon la décision appliquée par SCPI Invest : la
// première envoyée (les suivantes testent la règle C3 « seconde décision »)
const FILTRES = [
  ['tous', 'Tous', () => true],
  ['a-traiter', 'À traiter', (appliquee) => !appliquee],
  ['acceptes', 'Acceptés', (appliquee) => appliquee?.decision === 'ACCEPTEE'],
  ['refuses', 'Refusés', (appliquee) => appliquee?.decision === 'REFUSEE'],
];

function Boite({ lire, envoyer, decider, prelever, verser, antidater, remettre }) {
  const requete = useQuery({ queryKey: ['outils', 'boite-scpi'], queryFn: () => lire() });
  const [section, setSection] = useState('dossiers');
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState('tous');
  const [choisi, setChoisi] = useState(null);

  const messages = useMemo(() => requete.data?.messages ?? [], [requete.data]);
  // US-14 : décisions déjà envoyées, par numéro de dossier (plus récente d'abord)
  const decisions = requete.data?.decisions ?? {};
  const decisionsDe = (m) => decisions[m.message?.idDossier] ?? [];
  // AN-46 : dernier accusé de réception envoyé, par numéro de dossier
  const accuses = requete.data?.accuses ?? {};
  const virements = requete.data?.virements ?? [];
  const filtres = useMemo(() => {
    const texte = recherche.trim().toUpperCase();
    const garder = FILTRES.find(([id]) => id === filtre)[2];
    return messages.filter(
      (m) =>
        (!texte ||
          (m.cle ?? '').toUpperCase().includes(texte) ||
          String(m.message?.codeSCPI ?? '').includes(texte)) &&
        garder((decisions[m.message?.idDossier] ?? []).at(-1)),
    );
  }, [messages, recherche, filtre, decisions]);
  const ouvert = messages.find((m) => cle(m) === choisi) ?? filtres[0] ?? null;
  const compte = {
    dossiers: messages.length,
    virements: virements.length,
    mandats: requete.data?.mandats?.length ?? 0,
    revenus: requete.data?.revenus?.envoyes?.length ?? 0,
  };

  return (
    <div className="boite-scpi__app">
      <aside className="boite-scpi__menu">
        <span className="pastille-dev">Outil de test — dev</span>
        <nav aria-label="Sections de la boîte">
          <span className="boite-scpi__menu-titre">Société de gestion</span>
          {SECTIONS.map(([id, libelle]) => (
            <button
              key={id}
              type="button"
              className={`boite-scpi__section${section === id ? ' boite-scpi__section--active' : ''}`}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => setSection(id)}
            >
              {libelle} <b>{requete.data ? compte[id] : '…'}</b>
            </button>
          ))}
        </nav>
        {requete.data && <EtatKafka kafka={requete.data.kafka} />}
        <RemiseAZero remettre={remettre} />
      </aside>

      <section className="boite-scpi__corps">
        <div className="boite-scpi__entete">
          <div>
            <h1>Boîte de réception de la SCPI</h1>
            <p className="boite-scpi__aide">
              Ce que SCPI Invest envoie à la société de gestion, et ce qu’elle lui répond.
            </p>
          </div>
          <div className="boite-scpi__resume">
            {requete.data && <Resume donnees={requete.data} />}
            <button
              type="button"
              className="btn btn--clair"
              onClick={() => requete.refetch()}
              disabled={requete.isFetching}
            >
              {requete.isFetching ? 'Actualisation…' : 'Actualiser'}
            </button>
          </div>
        </div>

        {requete.isPending && <p className="boite-scpi__info">Chargement des messages…</p>}
        {requete.isError && (
          <p className="boite-scpi__erreur" role="alert">
            {requete.error.message} Vérifiez que le backend societe-gestion est lancé.
          </p>
        )}
        {requete.data && section === 'dossiers' && (
          <div className="boite-scpi__boite">
            <nav className="boite-scpi__liste" aria-label="Messages reçus">
              <div className="boite-scpi__recherche">
                <input
                  type="search"
                  placeholder="Dossier (BS-2026-001041) ou code SCPI…"
                  aria-label="Rechercher un dossier ou un code SCPI"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                />
              </div>
              <fieldset className="boite-scpi__filtres" aria-label="Filtrer les dossiers">
                {FILTRES.map(([id, libelle]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filtre === id}
                    className={`boite-scpi__filtre${filtre === id ? ' boite-scpi__filtre--actif' : ''}`}
                    onClick={() => setFiltre(id)}
                  >
                    {libelle}
                  </button>
                ))}
              </fieldset>
              {filtres.length === 0 && (
                <p className="boite-scpi__info">
                  {messages.length === 0 ? 'Aucun message reçu pour l’instant.' : 'Aucun résultat.'}
                </p>
              )}
              {filtres.map((m) => (
                <Element
                  key={cle(m)}
                  m={m}
                  derniere={decisionsDe(m)[0]}
                  actif={ouvert && cle(m) === cle(ouvert)}
                  choisir={() => setChoisi(cle(m))}
                />
              ))}
            </nav>
            <section className="boite-scpi__lecture">
              {ouvert ? (
                <Lecture
                  key={cle(ouvert)}
                  m={ouvert}
                  decisions={decisionsDe(ouvert)}
                  accuse={accuses[ouvert.message?.idDossier]}
                  virement={virements.find(
                    (v) => v.statut === 'rapproche' && v.idDossier === ouvert.message?.idDossier,
                  )}
                  envoyer={envoyer}
                  decider={decider}
                  antidater={antidater}
                />
              ) : null}
            </section>
          </div>
        )}
        {requete.data && section === 'virements' && <VirementsRecus virements={virements} />}
        {requete.data && section === 'mandats' && (
          <MandatsScpi
            mandats={requete.data.mandats ?? []}
            prelevements={requete.data.prelevements ?? {}}
            prelever={prelever}
          />
        )}
        {requete.data && section === 'revenus' && (
          <RevenusScpi revenus={requete.data.revenus} verser={verser} />
        )}
      </section>
    </div>
  );
}

// État de la lecture Kafka de la société de gestion (menu latéral)
function etatKafka(kafka) {
  if (!kafka.active) return ['Kafka désactivé', 'off'];
  if (kafka.connecte) return ['Kafka connecté', 'on'];
  const raison = kafka.erreur ? ` (${kafka.erreur})` : '';
  return [`Kafka injoignable${raison}`, 'ko'];
}

function EtatKafka({ kafka }) {
  const [libelle, etat] = etatKafka(kafka);
  return (
    <div className="boite-scpi__kafka">
      <span className={`boite-scpi__etat boite-scpi__etat--${etat}`}>{libelle}</span>
      <span className="boite-scpi__mono">
        {kafka.groupe ? `groupe ${kafka.groupe}` : '—'}
        {kafka.topic ? ` · ${kafka.topic}` : ''}
      </span>
    </div>
  );
}

// US-15 : virements reçus sur le compte de la SCPI (émis depuis « Ma banque ») et résultat
// du rapprochement : rapproché (paiement envoyé à SCPI Invest) ou anomalie (motif)
export function VirementsRecus({ virements }) {
  return (
    <section className="boite-scpi__virements" aria-label="Virements reçus">
      <h2>Virements reçus sur le compte de la SCPI</h2>
      <p className="boite-scpi__aide">
        La SCPI rapproche chaque virement de ses dossiers acceptés : bon bénéficiaire, référence
        dans le libellé, bon montant. Rapproché : le paiement est envoyé à SCPI Invest ; anomalie :
        rien n’est envoyé.
      </p>
      {virements.length === 0 ? (
        <p className="boite-scpi__info">Aucun virement reçu pour l’instant.</p>
      ) : (
        <table className="boite-scpi__table">
          <thead>
            <tr>
              <th scope="col">Reçu le</th>
              <th scope="col">Montant</th>
              <th scope="col">Libellé</th>
              <th scope="col">Résultat</th>
            </tr>
          </thead>
          <tbody>
            {virements.map((v) => (
              <tr key={v.idMessage}>
                <td>{date(v.recuLe)}</td>
                <td>{euros(v.montant)}</td>
                <td className="boite-scpi__mono">{v.libelle ?? '—'}</td>
                <td>
                  {v.statut === 'rapproche' ? (
                    <>
                      <span className="badge badge--acceptee">rapproché</span> dossier{' '}
                      <b>{v.idDossier}</b> — paiement envoyé, jouissance au {jour(v.dateJouissance)}
                    </>
                  ) : (
                    <>
                      <span className="badge badge--refusee">anomalie</span> {v.motifAnomalie}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

// Outil de test : remise à zéro des données de test des trois backends, après confirmation
function RemiseAZero({ remettre }) {
  const [confirmation, setConfirmation] = useState(false);
  const client = useQueryClient();
  const remise = useMutation({
    mutationFn: () => remettre(),
    onSettled: () => {
      setConfirmation(false);
      void client.invalidateQueries({ queryKey: ['outils', 'boite-scpi'] });
    },
  });
  return (
    <div className="boite-scpi__remise">
      {!confirmation && (
        <button
          type="button"
          className="btn btn--rouge"
          onClick={() => setConfirmation(true)}
          disabled={remise.isPending}
        >
          {remise.isPending ? 'Remise à zéro…' : 'Remettre à zéro les données de test'}
        </button>
      )}
      {confirmation && (
        <div
          className="boite-scpi__confirmation"
          role="alertdialog"
          aria-labelledby="remise-titre"
          aria-describedby="remise-texte"
        >
          <p id="remise-titre">
            <b>Effacer toutes les demandes ?</b>
          </p>
          <p id="remise-texte">
            Dossiers, versements programmés, décisions, virements, prélèvements, revenus, mouvements
            de la banque et messages Kafka seront définitivement effacés, y compris les essais des
            autres personnes sur cet environnement. Les comptes, les KYC et le catalogue sont
            gardés.
          </p>
          <button type="button" className="btn btn--rouge" onClick={() => remise.mutate()}>
            Oui, tout effacer
          </button>{' '}
          <button type="button" className="btn btn--clair" onClick={() => setConfirmation(false)}>
            Annuler
          </button>
        </div>
      )}
      {remise.isSuccess && <BilanRemise bilan={remise.data} />}
      {remise.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {remise.error.message}
        </p>
      )}
    </div>
  );
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

function bilanKafka(kafka) {
  if (!kafka.active) return 'Kafka désactivé ici : aucun message à effacer';
  if (kafka.erreur) return `effacement des messages Kafka impossible (${kafka.erreur})`;
  const total = Object.values(kafka.messagesEffaces).reduce((a, b) => a + b, 0);
  return `${pluriel(total, 'message')} Kafka effacé${total > 1 ? 's' : ''}`;
}

export function BilanRemise({ bilan: { resultats, erreur } }) {
  const { plateforme, banque, scpi } = resultats;
  const kafkaEnErreur = Boolean(scpi?.kafka?.erreur);
  return (
    <div
      className={erreur || kafkaEnErreur ? 'boite-scpi__erreur' : 'boite-scpi__succes'}
      role={erreur || kafkaEnErreur ? 'alert' : 'status'}
    >
      <b>{erreur || kafkaEnErreur ? 'Remise à zéro incomplète' : 'Données de test effacées'}</b>
      <ul>
        {plateforme && (
          <li>
            SCPI Invest : {pluriel(plateforme.dossiers, 'dossier')},{' '}
            {pluriel(plateforme.messagesTraites, 'message traité')}
            {plateforme.revenus !== undefined && (
              <>
                , {plateforme.revenus} revenu{plateforme.revenus > 1 ? 's reçus' : ' reçu'}
              </>
            )}
          </li>
        )}
        {banque && (
          <li>
            Banque : {pluriel(banque.virements, 'virement émis')}
            {banque.mouvements !== undefined && <>, {pluriel(banque.mouvements, 'mouvement')}</>}
          </li>
        )}
        {scpi && (
          <li>
            SCPI : {pluriel(scpi.decisions, 'décision')}, {pluriel(scpi.virements, 'virement reçu')}
            {scpi.prelevements !== undefined && <>, {pluriel(scpi.prelevements, 'prélèvement')}</>}
            {scpi.revenus !== undefined && (
              <>
                , {scpi.revenus} revenu{scpi.revenus > 1 ? 's versés' : ' versé'}
              </>
            )}
            , {pluriel(scpi.messagesBoite, 'message')} de la boîte
            {scpi.mandats !== undefined && <>, {pluriel(scpi.mandats, 'mandat')}</>} ;{' '}
            {bilanKafka(scpi.kafka)}
          </li>
        )}
      </ul>
      {erreur && <p>{erreur}</p>}
    </div>
  );
}

// Date AAAA-MM-JJ -> JJ/MM/AAAA
const jour = (aaaammjj) => (aaaammjj ? aaaammjj.split('-').reverse().join('/') : '—');

function Resume({ donnees }) {
  const { compteurs, messages, decisions = {} } = donnees;
  const dossiers = [...new Set(messages.map((m) => m.message?.idDossier).filter(Boolean))];
  // Décision appliquée par SCPI Invest : la première envoyée
  const appliquee = (id) => (decisions[id] ?? []).at(-1)?.decision;
  return (
    <dl className="boite-scpi__chiffres-entete">
      <div>
        <dt>à traiter</dt>
        <dd>{dossiers.filter((id) => !appliquee(id)).length}</dd>
      </div>
      <div>
        <dt>acceptés</dt>
        <dd>{dossiers.filter((id) => appliquee(id) === 'ACCEPTEE').length}</dd>
      </div>
      <div>
        <dt>doublons</dt>
        <dd>{compteurs.doublons}</dd>
      </div>
    </dl>
  );
}

// US-14 : libellé d'une décision envoyée, pour un badge (minuscules) ou une phrase
const DECISIONS = {
  ACCEPTEE: { badge: 'acceptée', libelle: 'Acceptée', classe: 'badge--acceptee' },
  REFUSEE: { badge: 'refusée', libelle: 'Refusée', classe: 'badge--refusee' },
};

function Element({ m, derniere, actif, choisir }) {
  const msg = m.message;
  return (
    <button
      type="button"
      className={`boite-scpi__element${actif ? ' boite-scpi__element--actif' : ''}`}
      onClick={choisir}
      aria-current={actif ? 'true' : undefined}
    >
      <span className="boite-scpi__haut">
        <b>{m.cle ?? 'sans clé'}</b>
        <span>{date(m.recuLe)}</span>
      </span>
      {m.invalide ? (
        <span className="badge badge--invalide">message illisible</span>
      ) : (
        <>
          <span>{euros(msg.montant)}</span>
          <span className="boite-scpi__bas">
            <span className="badge badge--code">{msg.codeSCPI}</span>
            {msg.nomSCPI && <span className="boite-scpi__nom-scpi">{msg.nomSCPI}</span>}
            {TYPES[msg.typeInvestissement] ?? msg.typeInvestissement}
            {m.doublon && <span className="badge badge--doublon">doublon</span>}
            {derniere && DECISIONS[derniere.decision] && (
              <span className={`badge ${DECISIONS[derniere.decision].classe}`}>
                {DECISIONS[derniere.decision].badge}
              </span>
            )}
          </span>
        </>
      )}
    </button>
  );
}

// Résultat affiché après un envoi, par message (accusé US-13, décision US-14) et variante
const RESULTATS = {
  'accuse:normal': 'Accusé de réception envoyé',
  'accuse:doublon': 'Doublon envoyé (même idMessage) : SCPI Invest doit l’ignorer',
  'accuse:invalide': 'Message invalide envoyé (sans dateReception) : SCPI Invest doit le rejeter',
  'decision:acceptee': 'Décision envoyée : acceptée (avec IBAN, BIC et référence de virement)',
  'decision:refusee': 'Décision envoyée : refusée',
  'decision:doublon': 'Doublon de la décision envoyé (même idMessage) : SCPI Invest doit l’ignorer',
  'decision:invalide': 'Décision invalide envoyée (sans decision) : SCPI Invest doit la rejeter',
};

// US-14 : décision(s) déjà envoyée(s) pour ce dossier. SCPI Invest n'applique que la
// première ; les suivantes servent à tester la règle C3 « seconde décision ».
function DecisionsEnvoyees({ decisions }) {
  if (decisions.length === 0) return null;
  return (
    <div className="boite-scpi__decisions" aria-label="Décisions envoyées">
      <span className="boite-scpi__decisions-titre">
        {decisions.length === 1
          ? 'Décision déjà envoyée'
          : `${decisions.length} décisions envoyées (la plus récente d’abord) — SCPI Invest n’applique que la première`}
      </span>
      <ul>
        {decisions.map((d) => (
          <li key={d.idMessage}>
            <span className={`badge ${DECISIONS[d.decision]?.classe ?? ''}`}>
              {DECISIONS[d.decision]?.libelle ?? d.decision}
            </span>{' '}
            le {date(d.envoyeeLe)}
            {d.decision === 'REFUSEE' && (
              <> — motif : {d.libelleMotif ? `« ${d.libelleMotif} »` : 'aucun (non communiqué)'}</>
            )}
            {d.referenceVirement && (
              <>
                {' '}
                — référence de virement <b className="boite-scpi__mono">{d.referenceVirement}</b>
              </>
            )}{' '}
            <span className="boite-scpi__mono">idMessage {d.idMessage}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Maquette A : étapes du dossier côté SCPI — reçu, décision, virement rapproché
function iconeEtape(etape) {
  if (etape.refus) return '✕';
  return etape.fait ? '✓' : '';
}

function Etapes({ decision, virement }) {
  const etapes = [
    { libelle: 'Reçu', fait: true },
    {
      libelle: decision?.decision === 'REFUSEE' ? 'Refusé' : 'Accepté',
      detail: decision?.referenceVirement,
      fait: Boolean(decision),
      refus: decision?.decision === 'REFUSEE',
    },
    {
      libelle: 'Virement rapproché',
      detail: virement && `jouissance au ${jour(virement.dateJouissance)}`,
      fait: Boolean(virement),
    },
  ];
  return (
    <ol className="boite-scpi__etapes" aria-label="Étapes du dossier">
      {etapes.map((e) => (
        <li
          key={e.libelle}
          className={`boite-scpi__etape${e.fait ? ' boite-scpi__etape--faite' : ''}${e.refus ? ' boite-scpi__etape--refus' : ''}`}
        >
          <span aria-hidden="true">{iconeEtape(e)}</span>
          {e.libelle}
          {e.detail && <small className="boite-scpi__mono">{e.detail}</small>}
        </li>
      ))}
    </ol>
  );
}

// US-18, outil de test (option 1 du BA, 02/12/2026) : dates choisies par le testeur, toutes
// facultatives — date de dépôt (SCPI Invest l'antidate, même année), date de réception
// (accusé) et date de jouissance imposée (acceptation) ; vides : dates normales.
function DatesDeTest({ dates, changer, idDossier, antidater }) {
  const client = useQueryClient();
  const antidatage = useMutation({
    mutationFn: () => antidater(idDossier, dates.depot),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['outils', 'boite-scpi'] }),
  });
  const champ = (nom, libelle) => (
    <label>
      <span>{libelle}</span>
      <input type="date" value={dates[nom]} onChange={(e) => changer(nom, e.target.value)} />
    </label>
  );
  return (
    <fieldset className="boite-scpi__dates-test">
      <legend>Dates de test (facultatives)</legend>
      <p className="boite-scpi__aide">
        À remplir avant de cliquer sur « Accusé de réception » ou « Accepter » : la date est envoyée
        avec le message et ne peut plus changer ensuite.
      </p>
      <div>
        {champ('depot', 'Date de dépôt chez SCPI Invest')}
        <button
          type="button"
          className="btn btn--clair"
          disabled={!idDossier || !dates.depot || antidatage.isPending}
          onClick={() => antidatage.mutate()}
        >
          Antidater
        </button>
      </div>
      {champ('reception', 'Date de réception (accusé)')}
      {champ('jouissance', 'Jouissance imposée (acceptation)')}
      {antidatage.isSuccess && (
        <output className="boite-scpi__succes">
          Dossier {antidatage.data.numero} déposé le {date(antidatage.data.demandeLe)} chez SCPI
          Invest.
        </output>
      )}
      {antidatage.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {antidatage.error.message}
        </p>
      )}
    </fieldset>
  );
}

// « Comète (COME) », ou « SCPI COME » si le message ne porte pas le nom
function nomScpi(msg) {
  return msg.nomSCPI ? `${msg.nomSCPI} (${msg.codeSCPI})` : `SCPI ${msg.codeSCPI}`;
}

function Lecture({ m, decisions, accuse, virement, envoyer, decider, antidater }) {
  // Maquette A : détails de l'investisseur (KYC, justificatifs) repliés par défaut
  const [details, setDetails] = useState(false);
  const [dates, setDates] = useState({ depot: '', reception: '', jouissance: '' });
  const changerDate = (nom, valeur) => setDates((d) => ({ ...d, [nom]: valeur }));
  // US-14 : saisie du motif, ouverte par « Refuser »
  const [refus, setRefus] = useState(null);
  const msg = m.message;
  const idDossier = typeof msg?.idDossier === 'string' ? msg.idDossier : null;
  // AN-46 : ni acceptation ni refus avant l'accusé de réception
  const sansAccuse = Boolean(idDossier) && !accuse;
  const client = useQueryClient();
  const envoi = useMutation({
    mutationFn: ({ quoi, variante, motif }) => {
      // Dates de test : envoyées seulement avec l'accusé normal et l'acceptation
      if (quoi === 'accuse') {
        const reception = variante === 'normal' ? dates.reception : '';
        return envoyer(idDossier, variante, reception);
      }
      const jouissance = variante === 'acceptee' ? dates.jouissance : '';
      return decider(idDossier, variante, motif, jouissance);
    },
    // Décision ou accusé envoyé : la boîte est relue pour afficher la décision sur le
    // dossier, ou ouvrir la décision après l'accusé (AN-46)
    onSuccess: (_message, { quoi, variante }) => {
      if (quoi === 'decision' || variante === 'normal')
        void client.invalidateQueries({ queryKey: ['outils', 'boite-scpi'] });
    },
  });
  const bouton = (quoi, variante, libelle, classe, bloque = false) => (
    <button
      type="button"
      className={`btn ${classe}`}
      disabled={!idDossier || envoi.isPending || bloque}
      onClick={() => envoi.mutate({ quoi, variante })}
    >
      {libelle}
    </button>
  );
  const envoyerRefus = (e) => {
    e.preventDefault();
    if (!refus.trim()) return;
    envoi.mutate({ quoi: 'decision', variante: 'refusee', motif: refus });
    setRefus(null);
  };
  const resultat = envoi.variables && `${envoi.variables.quoi}:${envoi.variables.variante}`;
  return (
    <>
      <div className="boite-scpi__titre">
        <div>
          <h2>
            {m.invalide ? 'Message illisible' : `Demande ${msg.idDossier ?? m.cle}`}
            {!m.invalide && msg.codeSCPI ? ` — ${nomScpi(msg)}` : ''}
          </h2>
          <p className="boite-scpi__meta">
            <span className="badge badge--recu">Reçu</span>
            {m.doublon && (
              <span className="badge badge--doublon">doublon : même idMessage déjà reçu</span>
            )}
            <span>reçu le {date(m.recuLe)}</span>
            <span className="boite-scpi__mono">
              partition {m.partition} · offset {m.offset}
            </span>
            {msg?.idMessage && <span className="boite-scpi__mono">idMessage {msg.idMessage}</span>}
          </p>
        </div>
        <div className="boite-scpi__actions">
          {/* Date de test saisie : rappelée sur le bouton, qui l'enverra */}
          {bouton(
            'accuse',
            'normal',
            dates.reception
              ? `Accusé de réception — ${jour(dates.reception)}`
              : 'Accusé de réception',
            'btn--clair',
          )}
          {bouton(
            'decision',
            'acceptee',
            dates.jouissance ? `Accepter — jouissance ${jour(dates.jouissance)}` : 'Accepter',
            'btn--vert',
            sansAccuse,
          )}
          <button
            type="button"
            className="btn btn--rouge"
            disabled={!idDossier || envoi.isPending || sansAccuse}
            aria-expanded={refus !== null}
            onClick={() => setRefus((r) => (r === null ? '' : null))}
          >
            Refuser
          </button>
        </div>
      </div>
      {sansAccuse && (
        <p className="boite-scpi__aide" role="note">
          Envoyez d’abord l’accusé de réception : la SCPI ne peut ni accepter ni refuser une demande
          sans accusé de réception.
        </p>
      )}
      {refus !== null && (
        <form className="boite-scpi__refus" onSubmit={envoyerRefus}>
          <label>
            <span>Motif du refus (obligatoire)</span>
            <input
              value={refus}
              maxLength={200}
              required
              placeholder="Ex. : Dossier KYC incomplet"
              onChange={(e) => setRefus(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="btn btn--rouge"
            disabled={envoi.isPending || !refus.trim()}
          >
            Envoyer le refus
          </button>
          <button type="button" className="btn btn--lien" onClick={() => setRefus(null)}>
            Annuler
          </button>
        </form>
      )}
      {!m.invalide && (
        <DatesDeTest
          dates={dates}
          changer={changerDate}
          idDossier={idDossier}
          antidater={antidater}
        />
      )}
      <DecisionsEnvoyees decisions={decisions} />
      <div className="boite-scpi__tests-c3">
        <span>Tester les règles C3 :</span>
        {bouton('accuse', 'doublon', 'Renvoyer le dernier accusé (doublon)', 'btn--lien')}
        {bouton('accuse', 'invalide', 'Accusé invalide', 'btn--lien')}
        {bouton('decision', 'doublon', 'Renvoyer la dernière décision (doublon)', 'btn--lien')}
        {bouton('decision', 'invalide', 'Décision invalide', 'btn--lien')}
      </div>
      {envoi.isSuccess && (
        <p className="boite-scpi__succes" role="status">
          {RESULTATS[resultat]} — idMessage{' '}
          <span className="boite-scpi__mono">{envoi.data.idMessage}</span>
        </p>
      )}
      {envoi.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {envoi.error.message}
        </p>
      )}
      {m.invalide ? (
        <pre className="boite-scpi__json">{m.brut}</pre>
      ) : (
        <>
          <Etapes decision={decisions[decisions.length - 1]} virement={virement} />
          <div className="boite-scpi__chiffres">
            <Chiffre titre="Montant" valeur={euros(msg.montant)} />
            <Chiffre titre="Parts" valeur={`${msg.nombreParts} × ${euros(msg.prixPart)}`} />
            <Chiffre
              titre="Type"
              valeur={TYPES[msg.typeInvestissement] ?? msg.typeInvestissement}
            />
            <Chiffre titre="Demandé le" valeur={date(msg.dateDemande)} />
          </div>
          <div className="boite-scpi__volet">
            <button
              type="button"
              className="boite-scpi__volet-titre"
              aria-expanded={details}
              onClick={() => setDetails((d) => !d)}
            >
              <span>Investisseur, KYC et justificatifs</span>
              <small>
                données personnelles masquées · {msg.justificatifs?.length ?? 0} pièce
                {(msg.justificatifs?.length ?? 0) > 1 ? 's' : ''}
              </small>
            </button>
            {details && <Details msg={msg} />}
          </div>
        </>
      )}
    </>
  );
}

function Chiffre({ titre, valeur }) {
  return (
    <div className="boite-scpi__chiffre">
      <span>{titre}</span>
      <b>{valeur}</b>
    </div>
  );
}

function Details({ msg }) {
  const [onglet, setOnglet] = useState('lisible');
  const [voir, setVoir] = useState(false);
  const affiche = voir ? msg : masquer(msg);
  const inv = affiche.investisseur ?? {};
  return (
    <div className="boite-scpi__details">
      <div className="boite-scpi__details-barre">
        <div className="boite-scpi__onglets" role="tablist">
          {[
            ['lisible', 'Vue lisible'],
            ['json', 'JSON brut'],
          ].map(([id, libelle]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={onglet === id}
              className={onglet === id ? 'actif' : ''}
              onClick={() => setOnglet(id)}
            >
              {libelle}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn--clair" onClick={() => setVoir((v) => !v)}>
          {voir ? 'Masquer' : 'Afficher'} les données personnelles
        </button>
      </div>
      {voir && (
        <p className="boite-scpi__avertissement">
          Données personnelles affichées : ne pas faire de capture d’écran ni les copier hors de cet
          outil.
        </p>
      )}
      {onglet === 'json' ? (
        <pre className="boite-scpi__json">{JSON.stringify(affiche, null, 2)}</pre>
      ) : (
        <div className="boite-scpi__grille">
          <Bloc
            titre="Dossier"
            valeurs={{
              'N° dossier': msg.idDossier,
              'Code SCPI': msg.codeSCPI,
              Mode: msg.modeInvestissement,
            }}
          />
          <Bloc titre="Identité" valeurs={inv.identite} />
          <Bloc titre="Coordonnées" valeurs={{ email: inv.email, ...inv.coordonnees }} />
          <Bloc titre="Situation" valeurs={inv.situation} />
          <Bloc titre="Déclarations" valeurs={inv.declarations} />
          <Bloc
            titre="Profil investisseur"
            valeurs={
              inv.profil && {
                Profil: inv.profil.profil,
                Score: inv.profil.score,
                Questionnaire: inv.profil.versionQuestionnaire,
                Validé: date(inv.profil.valideLe),
              }
            }
            vide="aucun profil validé"
          />
          <Bloc
            titre={`Justificatifs (${msg.justificatifs?.length ?? 0})`}
            valeurs={Object.fromEntries(
              (msg.justificatifs ?? []).map((j, i) => [`${i + 1}. ${j.type}`, j.nomFichier]),
            )}
            vide="aucun justificatif"
          />
        </div>
      )}
    </div>
  );
}

function Bloc({ titre, valeurs, vide = 'non renseigné' }) {
  const entrees = Object.entries(valeurs ?? {});
  return (
    <div className="boite-scpi__bloc">
      <h4>{titre}</h4>
      {entrees.length === 0 ? (
        <span className="boite-scpi__vide">{vide}</span>
      ) : (
        <dl>
          {entrees.map(([champ, valeur]) => (
            <div key={champ}>
              <dt>{LIBELLES[champ] ?? champ}</dt>
              <dd className={valeur === MASQUE ? 'boite-scpi__masque' : undefined}>
                {valeur === null || valeur === undefined ? (
                  <span className="boite-scpi__vide">non renseigné</span>
                ) : Array.isArray(valeur) ? (
                  valeur.join(', ')
                ) : (
                  String(valeur)
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
