# formation-ba-scpi-invest

Dépôt d'un prototype développé par des Business Analysts (BA) en formation,
sans connaissance du développement ni de git. Expliquer en langage simple,
ne jamais faire d'action git risquée (rebase, push forcé, `reset --hard`,
suppression de branche) et passer par les skills de `.claude/skills/`
(README) pour les gestes courants : nouvelle fonctionnalité, nouveau composant
(backend ou frontend), modèle de données, appel d'un backend depuis le frontend, lancement local,
déploiement, vérification du déploiement.

## Architecture

| Composant                     | Dossier                      | Stack                                                         | Port dans l'image | En local                                                                      |
| ----------------------------- | ---------------------------- | ------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------- |
| backend(s) `type: backend`    | `<name>/` (ex. `backend/`)   | Node / Express / TypeScript / Drizzle (npm, `tsx`)            | 8080              | `PORT=<port> npm run dev`, port 8080 pour `backend/`, suivant pour les autres |
| backend `societe-gestion`     | `societe-gestion/`           | idem ; SCPI partenaire simulée (lit Kafka, outil de test dev) | 8080              | `npm run dev` → 8081, base `docker compose up -d` → 5434                      |
| backend `banque-investisseur` | `banque-investisseur/`       | idem ; banque simulée de l'investisseur (virements → Kafka)   | 8080              | `npm run dev` → 8082, base `docker compose up -d` → 5433                      |
| gateway `type: gateway`       | — (fourni par la plateforme) | Traefik, routes dans `gateway.yaml`                           | 80                | pas de gateway : relais du serveur de dev du frontend                         |
| frontend `type: frontend`     | `frontend/`                  | React / Vite / React Router                                   | 8080              | http://localhost:5173 (`npm run dev`)                                         |

URLs, identiques dans les 4 environnements (`dev`, `qualif`, `preprod`, `prod`) :

- écran : `https://frontend.formation-ba-scpi-invest.<env>.check-consulting.net`
- backends : `https://gateway.formation-ba-scpi-invest.<env>.check-consulting.net/<backend>/...`
  (préfixe retiré par le gateway). Un backend n'a jamais d'adresse publique
  propre ; le navigateur n'appelle que le gateway.

Déploiement : merge sur `main` → CI (image taguée avec le sha court) → Kargo
écrit `tag.dev` dans `helm.yaml` (commit `promote(dev)` sur `main`) → ArgoCD.
Qualif : clic « Promote » dans Kargo. `main` avance donc tout seul : toujours
l'intégrer dans la branche avant d'envoyer (skill `deploy`).

## Conventions

**Backend**

- Couches : contrôleur (HTTP) → service (règles métier) → accès aux données.
- Logs : une ligne JSON par log sur stdout, niveau `LOG_LEVEL`, champ `layer`
  = `controller` / `service` / `db` sur les logs métier (seuls collectés dans
  le dashboard Grafana « Logs métier »). Plomberie (pino) : `backend/src/logging/`.
  Couche service : envelopper chaque nouveau service avec `loggable('<Nom>Service', { ... })`
  (`backend/src/logging/service.ts`). Jamais de données
  personnelles, d'arguments, de corps de requête ni de paramètres SQL dans
  les logs.
- Base PostgreSQL : `DATABASE_URL` injectée par la plateforme ; valeur locale
  par défaut (`backend/src/db/index.ts`) = base de `compose.yaml` du composant.
- Schéma : décrit dans `backend/src/db/schema.ts`, puis migration générée par
  `npm run db:generate` dans `backend/drizzle/` (appliquée au démarrage du
  backend). Ne jamais modifier une migration déjà sur `main`.

**Frontend**

- Adresse d'un backend : `apiBase(...)` dans `frontend/src/api.js` (une fonction par appel), calculée depuis
  l'adresse de la page. Elle vise encore `/backend` en dur : pour appeler un autre backend, la généraliser en `apiBase('<backend>')` (skill `nouvelle-fonctionnalite`). Jamais d'URL, d'environnement,
  de `localhost` ou de nom de dépôt écrits en dur.
- En local, `/api/<backend>` est relayé vers le backend du poste par
  `server.proxy` de `frontend/vite.config.js` : une entrée par backend.

**`helm.yaml`** (lu par la plateforme)

- Nouvelle application **à la fin** de `applications:` (Kargo repère les
  applications par leur position).
- `tag` en bloc, une valeur par ligne, sans commentaire en fin de ligne ;
  jamais modifié à la main (écrit par Kargo). Tag vide = composant pas encore
  déployé dans cet environnement (normal après un ajout).
- Valeurs littérales uniquement ; `replicas`, `tag`, `envList[].value` :
  valeur unique ou map par environnement.

**`gateway.yaml`**

- Il fige le routage : chaque backend y a un router `PathPrefix(`/<backend>`)`,
  un middleware `<backend>-strip`, un service `http://<backend>:80`, et le
  middleware `cors` commun (origines = frontends du projet, jamais `*`).
- `{{ .project }}`, `{{ .env }}`, `{{ .domain }}` disponibles : une seule
  configuration pour les 4 environnements.

**Qualité** (mêmes contrôles qu'en CI, `pr.yaml`)

- Chaque composant : `make lint`, `make test-unit`, `make test-integration`.
- Couverture ≥ 80 % (quality gate SonarQube) ; rapport local : `coverage/lcov.info` dans
  le dossier de chaque composant (`backend/`, `frontend/`).
- Tout nouveau code arrive avec ses tests unitaires.

**Git**

- Une fonctionnalité = une branche `feature/<nom>` partie d'un `main` à jour.
- Commits au nom du BA seul : jamais de ligne `Co-Authored-By: Claude`.
- Jamais de secrets, `.env`, bases locales ni gros fichiers dans un commit.

## Ne jamais faire sans un référent technique

- Modifier `helm.yaml` (les lignes `tag:` sont écrites par Kargo), `gateway.yaml`,
  `.github/` ou `.claude/`.
- `git push --force` sur `main`, `git reset --hard`, `git commit --no-verify`.
- Changer la version de PostgreSQL (16, fixée par la plateforme).

## Avant chaque commit

Dans chaque dossier modifié (`backend/`, `frontend/`) : `make lint`, `make test-unit`.
Le hook pre-commit formate (Prettier) et relance lint et tests unitaires : ne pas le contourner.
