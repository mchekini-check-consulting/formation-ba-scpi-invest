// US-18 (SCPI-266), écran « Boîte de réception de la SCPI » : la SCPI verse les revenus d'une
// période à ses placements sur une SCPI (dossiers payés, prélèvements effectués), comme une
// société de gestion qui annonce un « acompte de X € par part ». « Aperçu » montre le calcul
// par placement sans rien envoyer : payé au prorata des mois en jouissance, rien en
// nue-propriété ni hors jouissance, rien si la période a déjà été versée. « Verser » envoie
// les revenus à SCPI Invest et le crédit à la banque de l'investisseur (« Ma banque »).
// Deux variantes pour tester les règles C3 : doublon (dernier versement renvoyé à
// l'identique), message invalide (sans referencePaiement).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { date, euros } from './boiteScpi.js';
import ChoixMois, { FORMAT_MOIS } from './ChoixMois.jsx';
import ListeDeroulante from './ListeDeroulante.jsx';

// Date AAAA-MM-JJ -> JJ/MM/AAAA
const jour = (aaaammjj) => (aaaammjj ? aaaammjj.split('-').reverse().join('/') : '—');
// « 2026-10 » -> « 10/2026 »
const mois = (aaaamm) => aaaamm.split('-').reverse().join('/');
const periode = (debut, fin) => (debut === fin ? mois(debut) : `${mois(debut)} – ${mois(fin)}`);

const STATUTS = {
  a_verser: { classe: 'badge--acceptee', libelle: 'à verser' },
  deja_verse: { classe: 'badge--recu', libelle: 'déjà versé' },
  hors_jouissance: { classe: 'badge--doublon', libelle: 'hors jouissance' },
  nue_propriete: { classe: 'badge--refusee', libelle: 'nue-propriété : pas de revenus' },
};
const TYPES = {
  PLEINE_PROPRIETE: 'Pleine propriété',
  NUE_PROPRIETE: 'Nue-propriété',
  USUFRUIT: 'Usufruit',
};
const RESULTATS = {
  apercu: () => 'Aperçu calculé : rien n’a été envoyé',
  verser: (n) =>
    `${n} versement${n > 1 ? 's' : ''} envoyé${n > 1 ? 's' : ''} à SCPI Invest et à la banque`,
  doublon: () =>
    'Doublon du dernier versement envoyé (même idMessage) : SCPI Invest doit l’ignorer',
  invalide: () =>
    'Versement invalide envoyé (sans referencePaiement) : SCPI Invest doit le rejeter',
};

// Option de la liste : « Upéka (UPEK) — BS-2026-000005, BS-2026-000006 » ; nom inconnu
// (message d'avant le 02/12/2026) : le code seul
export const libelleScpi = ({ code, nom, placements }) => {
  const scpi = nom ? `${nom} (${code})` : code;
  return `${scpi} — ${placements.join(', ')}`;
};

export default function RevenusScpi({ revenus, verser }) {
  const scpis = revenus?.scpis ?? [];
  const envoyes = revenus?.envoyes ?? [];
  const [saisie, setSaisie] = useState({
    codeScpi: '',
    periodeDebut: '',
    periodeFin: '',
    montantParPart: '',
    // US-18, outil de test : date du versement (vide : aujourd'hui)
    dateVersement: '',
  });
  const client = useQueryClient();
  const envoi = useMutation({
    // Doublon : le dernier versement renvoyé tel quel, sans la saisie
    mutationFn: ({ variante }) =>
      verser(
        variante === 'doublon'
          ? { variante }
          : {
              ...saisie,
              codeScpi: saisie.codeScpi || scpis[0].code,
              montantParPart: Number(saisie.montantParPart.replace(',', '.')),
              variante,
            },
      ),
    onSuccess: (_resultat, { variante }) => {
      if (variante !== 'apercu')
        void client.invalidateQueries({ queryKey: ['outils', 'boite-scpi'] });
    },
  });
  const fixer = (champ) => (valeur) => setSaisie((s) => ({ ...s, [champ]: valeur }));
  const changer = (champ) => (e) => fixer(champ)(e.target.value);
  // Mois saisis au clavier : boutons actifs seulement au format AAAA-MM
  const complet =
    FORMAT_MOIS.test(saisie.periodeDebut) &&
    FORMAT_MOIS.test(saisie.periodeFin) &&
    saisie.montantParPart;
  const bouton = (variante, libelle, classe, actif = complet) => (
    <button
      type="button"
      className={`btn ${classe}`}
      disabled={!actif || envoi.isPending}
      onClick={() => envoi.mutate({ variante })}
    >
      {libelle}
    </button>
  );
  const lignes = envoi.data?.lignes ?? [];

  return (
    <section className="boite-scpi__virements" aria-label="Verser les revenus">
      <h2>Verser les revenus</h2>
      <p className="boite-scpi__aide">
        La SCPI verse un montant par part pour la période à tous ses placements : au prorata des
        mois en jouissance, rien en nue-propriété, en usufruit seulement pendant le démembrement.
        Une période n’est versée qu’une fois par placement.
      </p>
      {scpis.length === 0 ? (
        <p className="boite-scpi__info">
          Aucun placement chez la SCPI pour l’instant : il faut un dossier payé ou un prélèvement
          effectué.
        </p>
      ) : (
        <>
          <form className="boite-scpi__refus" onSubmit={(e) => e.preventDefault()}>
            <ListeDeroulante
              libelle="SCPI et ses dossiers"
              valeur={saisie.codeScpi || scpis[0].code}
              options={scpis.map((s) => ({ valeur: s.code, libelle: libelleScpi(s) }))}
              onChange={fixer('codeScpi')}
            />
            <ChoixMois
              libelle="Du mois"
              valeur={saisie.periodeDebut}
              onChange={fixer('periodeDebut')}
            />
            <ChoixMois
              libelle="Au mois"
              valeur={saisie.periodeFin}
              onChange={fixer('periodeFin')}
            />
            <label>
              <span>Montant par part pour la période (€)</span>
              <input
                inputMode="decimal"
                placeholder="Ex. : 2,50"
                value={saisie.montantParPart}
                onChange={changer('montantParPart')}
              />
            </label>
            <label>
              <span>Date du versement (vide : aujourd’hui)</span>
              <input type="date" value={saisie.dateVersement} onChange={changer('dateVersement')} />
            </label>
            {bouton('apercu', 'Aperçu', 'btn--clair')}
            {bouton('verser', 'Verser', 'btn--vert')}
          </form>
          <div className="boite-scpi__tests-c3">
            <span>Tester les règles C3 :</span>
            {bouton('doublon', 'Renvoyer le dernier versement (doublon)', 'btn--lien', true)}
            {bouton('invalide', 'Versement invalide', 'btn--lien')}
          </div>
        </>
      )}
      {envoi.isSuccess && (
        <output className="boite-scpi__succes">
          {RESULTATS[envoi.variables.variante](envoi.data.envoyes.length)}
        </output>
      )}
      {envoi.isError && (
        <p className="boite-scpi__erreur" role="alert">
          {envoi.error.message}
        </p>
      )}
      {lignes.length > 0 && (
        <table className="boite-scpi__table" aria-label="Calcul par placement">
          <thead>
            <tr>
              <th scope="col">Placement</th>
              <th scope="col">Type</th>
              <th scope="col">Parts</th>
              <th scope="col">Jouissance</th>
              <th scope="col">Mois</th>
              <th scope="col">Montant</th>
              <th scope="col">Résultat</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.referencePaiement}>
                <td>
                  <b>{l.origine}</b> <span className="boite-scpi__mono">{l.referencePaiement}</span>
                </td>
                <td>
                  {TYPES[l.type] ?? l.type}
                  {l.dureeDemembrement ? ` (${l.dureeDemembrement} ans)` : ''}
                </td>
                <td>{l.nombreParts}</td>
                <td>{jour(l.dateJouissance)}</td>
                <td>{l.moisEnJouissance}</td>
                <td>{euros(l.montant)}</td>
                <td>
                  <span className={`badge ${STATUTS[l.statut].classe}`}>
                    {STATUTS[l.statut].libelle}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {envoyes.length > 0 && (
        <table className="boite-scpi__table" aria-label="Revenus déjà versés">
          <thead>
            <tr>
              <th scope="col">Versé le</th>
              <th scope="col">SCPI</th>
              <th scope="col">Période</th>
              <th scope="col">Placement</th>
              <th scope="col">Montant</th>
            </tr>
          </thead>
          <tbody>
            {envoyes.map((r) => (
              <tr key={r.idMessage}>
                <td>{date(r.envoyeLe)}</td>
                <td>{r.codeScpi}</td>
                <td>{periode(r.periodeDebut, r.periodeFin)}</td>
                <td className="boite-scpi__mono">{r.referencePaiement}</td>
                <td>{euros(r.montant)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
