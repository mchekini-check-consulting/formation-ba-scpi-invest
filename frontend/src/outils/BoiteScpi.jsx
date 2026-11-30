// Écran de test « Boîte de réception de la SCPI » (dev et poste uniquement, maquette
// « B · Boîte de réception ») : les messages que SCPI Invest publie vers la SCPI partenaire
// (topic scpi.souscription.dossier.v1, US-12), tels que la société de gestion simulée
// (backend societe-gestion) les lit dans Kafka. « Accusé de réception » (US-13) renvoie
// l'accusé à SCPI Invest ; « Accepter » et « Refuser » (US-14) lui envoient la décision
// (refus avec un motif facultatif). Chacun a deux variantes pour tester les règles C3 :
// doublon, message invalide.
// Les messages contiennent le KYC : identité, coordonnées et email masqués par défaut.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { EnTete, LienInterne } from '../MiseEnPage.jsx';
import { useOnglet } from './onglet.js';
import {
  date,
  envoyerAccuse,
  envoyerDecision,
  euros,
  lireMessages,
  MASQUE,
  masquer,
  remettreAZero,
} from './boiteScpi.js';
import { outilsDeTestVisibles } from './environnement.js';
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
  remettre = remettreAZero,
  visible = outilsDeTestVisibles(),
}) {
  useOnglet('SCPI+ · Boîte SCPI', '/favicon-scpi.svg');

  return (
    <div className="cadre outils boite-scpi">
      <EnTete actions={false} />
      {visible ? (
        <Boite lire={lire} envoyer={envoyer} decider={decider} remettre={remettre} />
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

function Boite({ lire, envoyer, decider, remettre }) {
  const requete = useQuery({ queryKey: ['outils', 'boite-scpi'], queryFn: () => lire() });
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState(null);

  const messages = useMemo(() => requete.data?.messages ?? [], [requete.data]);
  // US-14 : décisions déjà envoyées, par numéro de dossier (plus récente d'abord)
  const decisions = requete.data?.decisions ?? {};
  const decisionsDe = (m) => decisions[m.message?.idDossier] ?? [];
  const filtres = useMemo(() => {
    const texte = recherche.trim().toUpperCase();
    return messages.filter(
      (m) =>
        !texte ||
        (m.cle ?? '').toUpperCase().includes(texte) ||
        String(m.message?.codeSCPI ?? '').includes(texte),
    );
  }, [messages, recherche]);
  const ouvert = messages.find((m) => cle(m) === choisi) ?? filtres[0] ?? null;

  return (
    <section className="boite-scpi__corps">
      <div className="boite-scpi__entete">
        <div>
          <span className="pastille-dev">Outil de test — dev</span>
          <h1>Boîte de réception de la SCPI</h1>
          <p className="boite-scpi__aide">
            Ce que SCPI Invest envoie à la SCPI partenaire, tel que la société de gestion le reçoit
            dans Kafka.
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
      <RemiseAZero remettre={remettre} />

      {requete.isPending && <p className="boite-scpi__info">Chargement des messages…</p>}
      {requete.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {requete.error.message} Vérifiez que le backend societe-gestion est lancé.
        </p>
      )}
      {requete.data && (
        <div className="boite-scpi__boite">
          <nav className="boite-scpi__liste" aria-label="Messages reçus">
            <div className="boite-scpi__recherche">
              <input
                type="search"
                placeholder="Rechercher un dossier (BS-2026-001041) ou un code SCPI…"
                aria-label="Rechercher un dossier ou un code SCPI"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
              />
            </div>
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
                envoyer={envoyer}
                decider={decider}
              />
            ) : null}
          </section>
        </div>
      )}
      {requete.data && <VirementsRecus virements={requete.data.virements ?? []} />}
    </section>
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
            Dossiers, décisions, virements et messages Kafka du parcours de souscription seront
            définitivement effacés, y compris les essais des autres personnes sur cet environnement.
            Les comptes, les KYC et le catalogue sont gardés.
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
          </li>
        )}
        {banque && <li>Banque : {pluriel(banque.virements, 'virement émis')}</li>}
        {scpi && (
          <li>
            SCPI : {pluriel(scpi.decisions, 'décision')}, {pluriel(scpi.virements, 'virement reçu')}
            , {pluriel(scpi.messagesBoite, 'message')} de la boîte ; {bilanKafka(scpi.kafka)}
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
  const { kafka, compteurs, messages } = donnees;
  const dossiers = new Set(messages.map((m) => m.cle)).size;
  const etat = !kafka.active
    ? ['Kafka désactivé', 'off']
    : kafka.connecte
      ? ['Kafka connecté', 'on']
      : [`Kafka injoignable${kafka.erreur ? ` (${kafka.erreur})` : ''}`, 'ko'];
  return (
    <dl className="boite-scpi__chiffres-entete">
      <div>
        <dt>messages</dt>
        <dd>{compteurs.lus}</dd>
      </div>
      <div>
        <dt>dossiers</dt>
        <dd>{dossiers}</dd>
      </div>
      <div>
        <dt>doublons</dt>
        <dd>{compteurs.doublons}</dd>
      </div>
      <div>
        <dt className={`boite-scpi__etat boite-scpi__etat--${etat[1]}`}>{etat[0]}</dt>
        <dd className="boite-scpi__mono">{kafka.topic ?? '—'}</dd>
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

function Lecture({ m, decisions, envoyer, decider }) {
  const [details, setDetails] = useState(true);
  // US-14 : saisie du motif, ouverte par « Refuser »
  const [refus, setRefus] = useState(null);
  const msg = m.message;
  const idDossier = typeof msg?.idDossier === 'string' ? msg.idDossier : null;
  const client = useQueryClient();
  const envoi = useMutation({
    mutationFn: ({ quoi, variante, motif }) =>
      quoi === 'accuse' ? envoyer(idDossier, variante) : decider(idDossier, variante, motif),
    // Décision envoyée : la boîte est relue pour afficher la décision sur le dossier
    onSuccess: (_message, { quoi }) => {
      if (quoi === 'decision')
        void client.invalidateQueries({ queryKey: ['outils', 'boite-scpi'] });
    },
  });
  const bouton = (quoi, variante, libelle, classe) => (
    <button
      type="button"
      className={`btn ${classe}`}
      disabled={!idDossier || envoi.isPending}
      onClick={() => envoi.mutate({ quoi, variante })}
    >
      {libelle}
    </button>
  );
  const envoyerRefus = (e) => {
    e.preventDefault();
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
            {!m.invalide && msg.codeSCPI ? ` — SCPI ${msg.codeSCPI}` : ''}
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
          <button type="button" className="btn btn--bleu" onClick={() => setDetails((d) => !d)}>
            {details ? 'Masquer les détails' : 'Détails'}
          </button>
          {bouton('accuse', 'normal', 'Accusé de réception', 'btn--clair')}
          {bouton('decision', 'acceptee', 'Accepter', 'btn--vert')}
          <button
            type="button"
            className="btn btn--rouge"
            disabled={!idDossier || envoi.isPending}
            aria-expanded={refus !== null}
            onClick={() => setRefus((r) => (r === null ? '' : null))}
          >
            Refuser
          </button>
        </div>
      </div>
      {refus !== null && (
        <form className="boite-scpi__refus" onSubmit={envoyerRefus}>
          <label>
            <span>Motif du refus (facultatif)</span>
            <input
              value={refus}
              maxLength={200}
              placeholder="Ex. : Dossier KYC incomplet — vide : refus sans motif"
              onChange={(e) => setRefus(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn--rouge" disabled={envoi.isPending}>
            Envoyer le refus
          </button>
          <button type="button" className="btn btn--lien" onClick={() => setRefus(null)}>
            Annuler
          </button>
        </form>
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
          <div className="boite-scpi__chiffres">
            <Chiffre titre="Montant" valeur={euros(msg.montant)} />
            <Chiffre titre="Parts" valeur={`${msg.nombreParts} × ${euros(msg.prixPart)}`} />
            <Chiffre
              titre="Type"
              valeur={TYPES[msg.typeInvestissement] ?? msg.typeInvestissement}
            />
            <Chiffre titre="Demandé le" valeur={date(msg.dateDemande)} />
          </div>
          {details ? (
            <Details msg={msg} />
          ) : (
            <p className="boite-scpi__info">
              Cliquez sur « Détails » pour voir le contenu complet du message.
            </p>
          )}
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
