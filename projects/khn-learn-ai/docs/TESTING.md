# Tests et vérifications

Résultats de la dernière exécution complète (8 décembre 2026, dans le conteneur de développement) :

| Vérification | Commande | Résultat |
|---|---|---|
| TypeScript strict | `npm run typecheck` | 0 erreur |
| ESLint (config Expo + règles React Compiler) | `npx eslint . --max-warnings 0` | 0 erreur, 0 avertissement |
| Tests unitaires et composants (Jest) | `npx jest` | 232 tests, 23 suites, tous réussis |
| Types des Edge Functions (Deno) | `npm run functions:check` | OK |
| Tests des Edge Functions (Deno) | `npm run functions:test` | 44 tests réussis |
| Base de données (pgTAP) | `npm run db:test:local` (PostgreSQL 16) et `npm run db:test` (Supabase local, `pg_prove`) | 78 assertions réussies (53 + 25) sur les deux |
| Bundles de production | `npx expo export --platform android --platform ios --platform web` | 3 plateformes exportées |
| Absence de secrets dans les bundles | recherche de la CI sur l'export | aucune occurrence |
| Clé serveur refusée comme clé publique | `EXPO_PUBLIC_SUPABASE_ANON_KEY=<valeur> npx expo config --type public` | 8 valeurs : 5 refusées (clé secrète `sb_secret_…`, JWT `service_role` minimal ou complet, avec ou sans espaces autour), 3 acceptées (clé publishable, JWT `anon`, aucune clé) ; `npx expo export` arrêté avec une clé secrète |
| Clés serveur des fonctions (Supabase local) | `npm run functions:keys:local` | 12 vérifications réussies ([détail](#clés-serveur-des-fonctions)) |
| Parcours connectés de bout en bout (Supabase local) | `npm run e2e:local` | 28 vérifications réussies (3 exécutions consécutives le 7 décembre, 1 le 8 après le changement des clés) |

8 décembre 2026 : migrations `20261208000100_lint_search_path.sql` et
`20261208000200_perf_indexes_policies.sql` ajoutées ; pgTAP rejoué avec elles sur PostgreSQL 16 :
78 assertions réussies ; matrice d'accès identique avant et après (voir
[Matrice d'accès](#matrice-daccès-rls)). Vérifications du projet hébergé :
[Projet Supabase hébergé](#projet-supabase-hébergé).

8 décembre 2026, ensuite : `ai-gateway` et `account` acceptent les nouvelles clés API Supabase
(clé secrète de `SUPABASE_SECRET_KEYS`, sinon clé legacy `service_role`) et le build refuse une clé
serveur comme clé publique. Toutes les vérifications du tableau ont été rejouées après ce
changement. Puis messages d'inscription propres aux refus d'e-mail du serveur (adresse hors de
l'équipe sans SMTP personnalisé, limite d'e-mails, adresse refusée) : typecheck, ESLint, Jest,
export et recherche de secrets rejoués.

## Ce que couvrent les suites

**Jest** (`src/**/__tests__`)

- Domaine : correction des 5 types de questions, quiz intelligent, révision espacée (SM-2 adapté),
  XP, niveaux, séries et badges, âge et niveaux scolaires, validation des formulaires, code parent
  (blocages progressifs), constructeurs de fiches et de cartes, statistiques d'administration.
- Services : chat en streaming (événements SSE, remplacement après modération, erreurs), agents de
  création de cours (ordre, rédacteurs en parallèle, relance d'une erreur transitoire, arrêt sur
  blocage de sécurité ou cours refusé par le relecteur), pièces jointes (taille, types), demande de
  réinitialisation du mot de passe (limite d'e-mails signalée, aucune révélation de compte),
  inscription (confirmation demandée ; adresse hors de l'équipe sans SMTP personnalisé, limite
  d'e-mails et adresse refusée signalées chacune par leur message).
- Bibliothèques : analyseur Markdown, découpage pour la synthèse vocale, flux SSE, typographie
  française, catalogue des assistants, normalisation des questions générées, détection du retour du
  réseau.
- Contenus : les 9 cours respectent le contrat partagé et les limites de la base, chaque question a
  une réponse correcte, le seed SQL est identique au contenu embarqué.
- i18n : mêmes clés et mêmes variables en français et en anglais, aucune chaîne vide, espaces
  insécables français.
- Thème : contrastes texte/fond conformes WCAG AA dans les deux thèmes.
- Composants : `Button` (état désactivé atténué et inactif), `Markdown` (titres, gras, code).

**Deno** (`supabase/functions/**/*_test.ts`) : la passerelle IA complète avec un faux modèle et un
faux stockage (authentification, tailles, validation, appartenance du profil, contrôle parental,
quotas, modération d'entrée et de sortie, message de soutien, mémoire, agents de cours, jeton de
relecture, refus remplaçant une réponse partielle), le nettoyage des sorties, les prompts (mineurs,
voix, pratique des langues, numéros d'aide), l'adaptateur du SDK Anthropic (réflexion désactivée
seulement pour les modèles qui l'acceptent), la fonction `account`, le choix de la clé serveur
(clé secrète avant la clé legacy, valeurs inutilisables écartées, aucune clé : refus de démarrer)
et la clé de signature des jetons de relecture (`AI_SIGNING_SECRET`, sinon la clé serveur).

**pgTAP** (`supabase/tests/database`) : RLS sur toutes les tables, création du profil à
l'inscription, refus des comptes de moins de 15 ans, isolation entre comptes, profils enfants
(âge, nombre), contrôle parental réservé au titulaire, privilèges par colonne, synchronisation,
export RGPD, rôles et console d'administration (statistiques, changements de rôle, audit,
signalements).

## Base de données sans Docker

`scripts/test-db-local.sh` applique migrations, seed et tests sur un PostgreSQL ordinaire avec
pgTAP, grâce à `scripts/db/supabase_shim.sql` qui reproduit le schéma `auth` et les rôles
de Supabase. Connexion par les variables `PG*` habituelles.

```bash
sudo apt-get install -y postgresql-16 postgresql-16-pgtap   # Debian / Ubuntu
sudo -u postgres createuser --superuser "$USER"
npm run db:test:local
```

Avec Docker et la CLI Supabase : `npm run db:test` (exécute `supabase test db`).

### Matrice d'accès (RLS)

`scripts/db/rls-matrix.sql` vérifie qu'un changement de politiques ou de privilèges ne change pas
les droits. Dans une transaction annulée, il crée deux membres, un modérateur et un administrateur,
des cours privés, signalés et en brouillon, puis relève pour l'anonyme et chaque compte ce qu'il voit
(16 lectures) et l'issue de 46 écritures sur `courses`, `lessons`, `questions` et `subjects`
(lignes touchées ou code d'erreur), chacune annulée : 310 résultats. Il se termine toujours par
`ERROR: MATRIX md5=<empreinte> <résultats>`. Même empreinte avant et après un changement = mêmes
droits. Référence actuelle (migrations jusqu'à `20261208000200`, seed du dépôt) :
`d874294caa478371c0115dceb367e39d`.

```bash
psql -d khn_learn_test -f scripts/db/rls-matrix.sql   # après npm run db:test:local
```

## QA de l'application

Parcours vérifiés dans un navigateur (Playwright, export web, mode local) en thème clair et sombre :
accueil, onboarding, tableau de bord, bibliothèque, cours, leçon (Markdown, lecture), fin de leçon
(+20 XP), progression du cours, quiz complet avec corrections, résultats et badge, révision, profil,
réglages (taille de texte normale et très grande), écrans IA en mode local (message d'indisponibilité),
administration (accès refusé sans rôle). Tailles testées : 375×667, 390×844, 820×1180 (tablette),
844×390 (paysage). Aucune erreur dans la console.

`node scripts/capture-screenshots.mjs` reproduit les captures du README (`docs/screenshots`).

## Bout en bout avec Supabase local

`scripts/e2e-local.mjs` construit l'export web avec l'URL et la clé publique de la pile locale,
le sert sur `http://127.0.0.1:8082`, puis pilote Chromium sur un téléphone de 390×844 et contrôle
chaque étape dans la base avec la clé de service locale. Il crée un compte jetable (e-mail unique),
un second compte et un cours de test en brouillon, promeut le premier compte administrateur, puis
efface toutes ces données à la fin, même en cas d'échec. Il refuse toute URL d'API qui n'est pas
locale.

```bash
npx supabase start     # base, Auth, API, runtime Edge (sert les deux fonctions), serveur de mails Mailpit
npm run e2e:local      # npm run e2e:local -- --skip-build : réutilise le dernier export
```

Les 28 vérifications :

- **Compte** : inscription (compte, profil « member », apprenant créés côté serveur), onboarding,
  déconnexion (session retirée de l'appareil), connexion (mauvais mot de passe refusé, XP et profil
  enfant restaurés depuis le serveur), export JSON, mot de passe oublié (e-mail reçu par Mailpit,
  lien ouvert, nouveau mot de passe accepté par le serveur), suppression du compte (utilisateur et
  données effacés, journal d'audit anonymisé).
- **Apprentissage et hors ligne** : leçon et quiz synchronisés dans Postgres ; leçon terminée sans
  réseau, absente du serveur tant que le réseau est coupé, envoyée dès son retour ; cours publié par
  l'administration, téléchargé, puis relu sans réseau après rechargement de la page (contenu lu dans
  SQLite).
- **Enfants** : profil enfant avec contrôles par défaut protecteurs, code parent puis réglage
  enregistré côté serveur, mode enfant (AI CREATOR verrouillé, création de cours bloquée), sortie du
  mode enfant (mauvais code refusé), code parent effacé à la déconnexion, limite de temps de 15 min
  (horloge de la page avancée de 16 min : écran de fin, levé par le code parent).
- **IA** : passerelle atteinte en mode enfant et adulte.
- **Administration** : console invisible pour un membre puis visible après promotion, statistiques,
  réglage d'assistant, matière renommée puis rétablie, rôle d'un autre compte changé, cours publié,
  signalement envoyé depuis un cours puis traité ; chaque modification est vérifiée dans le journal
  d'audit.
- Aucune erreur JavaScript dans la page (en cas d'échec, les dernières erreurs de la console sont
  affichées).

Sans `ANTHROPIC_API_KEY` dans l'environnement des fonctions, les étapes IA attendent le message
« IA non configurée ». Avec une clé : servir les fonctions avec
`npx supabase functions serve --env-file supabase/functions/.env.local` puis lancer
`E2E_EXPECT_AI=on npm run e2e:local` (non exécuté ici, faute de clé).

Points à connaître :

- Le port 8082 doit être libre : le lien de réinitialisation du mot de passe revient vers lui
  (`http://127.0.0.1:8082/**` figure dans les URL de redirection de `supabase/config.jsonc`).
- En local, Auth ne limite pas le nombre d'e-mails par heure (`auth.rate_limit.email_sent` ne
  s'applique qu'avec un SMTP configuré) ; seul le délai entre deux e-mails à la même adresse
  (`max_frequency`, 1 s) s'applique. Sur un projet hébergé, la limite horaire s'applique : l'écran
  « Mot de passe oublié » affiche alors « Trop de demandes d'e-mail », tandis que le délai par adresse
  reçoit la même réponse qu'un envoi réussi, pour ne pas révéler qu'un compte existe (testé par Jest
  avec les messages exacts du serveur Auth).
- Sur le web, chaque écran est un module chargé à la demande : hors ligne, seuls les écrans déjà
  ouverts s'affichent, et à condition que l'hébergeur serve les fichiers versionnés avec un cache
  long, ce que fait le serveur de test. Les apps Android et iOS embarquent tout leur code.

Conditions de l'exécution du 7 décembre 2026 : images Docker utilisées par la CLI Supabase 3.5
(PostgreSQL 17, Auth v2.199, PostgREST, Kong, runtime Edge v1.80.0, Mailpit). Le proxy TLS du
conteneur de développement empêchait le runtime Edge de télécharger les paquets npm des fonctions :
son cache a été prérempli avec le cache Deno de la machine hôte (mêmes paquets). Sur un poste
normal, `supabase start` les télécharge lui-même.

### Défauts trouvés et corrigés grâce à ce scénario

- Une erreur d'affichage dans n'importe quel écran donnait une page blanche : l'écran d'erreur
  racine, rendu hors des fournisseurs de l'app, plantait à son tour. Il apporte désormais son thème.
- Une progression faite hors ligne n'était envoyée qu'à la synchronisation suivante (jusqu'à
  5 min) : elle part maintenant dès le retour du réseau.
- Un écran de cours ouvert avant la synchronisation du catalogue (lien direct vers un cours tout
  juste publié) restait sur « Cours introuvable » : il se met à jour après la synchronisation.
- La limite horaire d'envoi d'e-mails d'Auth affichait le message du quota IA (« Limite quotidienne
  atteinte. Revenez demain. ») : message dédié.
- `supabase test db` exécutait aussi le shim prévu pour PostgreSQL sans Supabase et échouait : le
  shim a quitté `supabase/tests`.

## Clés serveur des fonctions

Les deux fonctions prennent la clé secrète `default` de `SUPABASE_SECRET_KEYS`, sinon la clé legacy
`SUPABASE_SERVICE_ROLE_KEY`, et refusent de démarrer sans l'une ou l'autre. Le runtime Edge local
ne fournit que les clés legacy : `npm run e2e:local` ne couvre donc que ce chemin.
`scripts/functions-keys-local.mjs` lance chaque fonction avec Deno, branchée sur la pile locale,
avec exactement les variables serveur de chaque cas, sans clé Anthropic :

| Variables serveur | Attendu |
|---|---|
| `SUPABASE_SECRET_KEYS` avec la clé secrète de la pile, sans clé legacy (projet dont les clés legacy sont désactivées) | `ai-gateway` : appelant authentifié, profil, apprenant, contrôles et quotas lus, arrêt à `503 ai_not_configured` ; jeton inconnu refusé (`401`). `account` : suppression acceptée (`200`), compte et profil d'apprenant effacés |
| `SUPABASE_SERVICE_ROLE_KEY` seule | mêmes 4 vérifications |
| Témoin : clé secrète invalide | `ai-gateway` en échec (`500`) ; `account` : suppression refusée, compte intact |
| Aucune clé | les deux fonctions refusent de démarrer |

Chaque cas utilise un compte jetable, supprimé à la fin. Le script refuse toute URL d'API non
locale. Prérequis : `npx supabase start` (le runtime Edge peut être exclu).

## Projet Supabase hébergé

Déployé le 8 décembre 2026 avec le connecteur Supabase (région `eu-west-3`) ; fonctions redéployées
le même jour (version 2) pour les nouvelles clés API. Toutes les vérifications ci-dessous passent
par la base ou l'API de gestion : aucun appel HTTP au projet n'a été possible depuis cet
environnement (voir [Non vérifié ici](#non-vérifié-ici)).

| Vérification | Méthode | Résultat |
|---|---|---|
| Schéma identique au dépôt | Empreintes (fonctions, privilèges des rôles `anon` et `authenticated`, RLS, politiques, colonnes, contraintes, index, déclencheurs) comparées à une base PostgreSQL 16 construite depuis les fichiers du dépôt | 10 empreintes identiques (contrôle refait après les 6 migrations) |
| Données initiales | Empreintes md5 des lignes (matières, assistants, cours, leçons, questions) et nombre d'espaces insécables | 6 empreintes identiques (449 espaces insécables conservées) |
| Historique des migrations | `supabase_migrations.schema_migrations` | 6 versions, mêmes numéros que les fichiers |
| Alertes de sécurité Supabase | Conseiller de sécurité | `search_path` non fixé sur `min_account_age` : corrigé par `20261208000100` ; restent 12 alertes assumées, de deux types (ci-dessous) |
| Alertes de performance Supabase | Conseiller de performance | Avant `20261208000200` : 15 clés étrangères sans index, 5 doubles politiques permissives (insertion et mise à jour de `courses`, lecture de `lessons`, `questions` et `subjects`). Après : aucune. Reste « index jamais utilisé » (INFO), attendu sans trafic réel |
| Droits inchangés par `20261208000200` | [Matrice d'accès](#matrice-daccès-rls), transaction annulée | Même empreinte sur les bases locales avant et après, et sur le projet hébergé avant et après ; aucune donnée restante |
| Lecture anonyme | Rôle `anon`, mêmes règles que l'API REST | 4 tables lisibles (8 matières, 9 cours, 27 leçons, 73 questions), 18 refusées ; identique à la base de référence |
| Comptes, RLS, contrôle parental | Deux comptes de test dans une transaction annulée | Résultats ci-dessous ; aucune donnée restante (0 compte, 0 profil) |
| Code des fonctions (version 2) | Code stocké relu via l'API de gestion, comparé octet par octet | `account` : 5 fichiers sur 5 identiques ; `ai-gateway` : 20 sur 20 identiques (les 2 fichiers ne contenant que des types ne sont pas embarqués, sans effet à l'exécution) |

Transaction de test (annulée) :

- inscription : profil créé ; profil « self » créé quand l'année de naissance est fournie ;
  titulaire de moins de 15 ans refusé (`account_holder_too_young`) ;
- profil enfant : contrôle parental créé automatiquement ; profil enfant majeur refusé
  (`child_profile_must_be_minor`) ;
- auto-promotion administrateur refusée (`permission denied for table profiles`), `is_admin()` faux,
  `admin_stats()` refusé (`forbidden`), `sync_pull()` répond ;
- un second compte ne voit ni les profils d'apprenant ni le contrôle parental du premier (0 ligne),
  ne peut pas créer de profil chez lui (refus RLS) et ne modifie aucune de ses lignes (0 ligne).

Alertes assumées : `0028` (3 fonctions `SECURITY DEFINER` exécutables par `anon`) et `0029` (9
exécutables par `authenticated`). `is_admin`, `is_staff`, `is_reported_course` et `owns_learner`
sont appelées par les politiques RLS, doivent rester exécutables et renvoient `false` sans session ;
les 5 fonctions `admin_*` commencent par vérifier le rôle administrateur et répondent `forbidden`
sinon (code relu ; testé ci-dessus pour `admin_stats`, et par pgTAP pour `admin_stats`,
`admin_set_role` et `admin_ai_usage_by_assistant`).

## Non vérifié ici

- Appels réels à l'API Claude (pas de clé `ANTHROPIC_API_KEY` dans cet environnement) : qualité
  des réponses, streaming réel, modération par le modèle, agents de création de cours.
- Projet Supabase hébergé : appels HTTP réels (API REST, Auth, fonctions), l'accès réseau à son hôte
  n'ayant pas été accordé à cet environnement ; envoi d'e-mails par un vrai SMTP (en local, les
  e-mails sont captés par Mailpit ; la confirmation d'inscription y est désactivée) ; réglages Auth
  du tableau de bord. Contrôle simple : relier l'application au projet (SETUP.md) et s'inscrire.
- Fonctions hébergées avec la clé secrète : présence d'une clé secrète `default` dans
  `SUPABASE_SECRET_KEYS` sur le projet et son usage par les fonctions déployées. Ce chemin n'est
  vérifié qu'en local (`npm run functions:keys:local`). Avant de désactiver les clés legacy : les
  conditions de [SETUP.md §3](SETUP.md#3-projet-supabase-hébergé).
- Builds natifs signés et exécution sur appareils Android et iOS : trousseau, SQLite natif,
  reconnaissance vocale, notifications, retour haptique, appareil photo, vraie coupure réseau.

## Intégration continue

`.github/workflows/khn-learn-ai.yml` (à la racine du dépôt) se lance à chaque pull request et à
chaque push sur `main` touchant `projects/khn-learn-ai/` : typecheck, ESLint, Jest, export des
bundles et recherche de secrets, refus d'une clé secrète comme clé publique, vérification et tests
Deno, puis migrations + seed + pgTAP sur PostgreSQL 16. Le scénario de bout en bout et
`functions:keys:local` n'y figurent pas : ils demandent Docker et la pile Supabase.
