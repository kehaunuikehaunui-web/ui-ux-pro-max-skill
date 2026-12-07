# Tests et vérifications

Résultats de la dernière exécution complète (7 décembre 2026, dans le conteneur de développement) :

| Vérification | Commande | Résultat |
|---|---|---|
| TypeScript strict | `npm run typecheck` | 0 erreur |
| ESLint (config Expo + règles React Compiler) | `npx eslint . --max-warnings 0` | 0 erreur, 0 avertissement |
| Tests unitaires et composants (Jest) | `npx jest` | 222 tests, 21 suites, tous réussis |
| Types des Edge Functions (Deno) | `npm run functions:check` | OK |
| Tests des Edge Functions (Deno) | `npm run functions:test` | 35 tests réussis |
| Base de données (pgTAP, PostgreSQL 16) | `npm run db:test:local` | 78 assertions réussies (53 + 25) |
| Bundles de production | `npx expo export --platform android --platform ios --platform web` | 3 plateformes exportées |
| Absence de secrets dans les bundles | voir la CI | aucune occurrence |
| Parcours connectés de bout en bout (Supabase local) | `npm run e2e:local` | 20 vérifications réussies, 3 exécutions consécutives |

## Ce que couvrent les suites

**Jest** (`src/**/__tests__`)

- Domaine : correction des 5 types de questions, quiz intelligent, révision espacée (SM-2 adapté),
  XP, niveaux, séries et badges, âge et niveaux scolaires, validation des formulaires, code parent
  (blocages progressifs), constructeurs de fiches et de cartes, statistiques d'administration.
- Services : chat en streaming (événements SSE, remplacement après modération, erreurs), agents de
  création de cours (ordre, rédacteurs en parallèle, relance d'une erreur transitoire, arrêt sur
  blocage de sécurité ou cours refusé par le relecteur), pièces jointes (taille, types).
- Bibliothèques : analyseur Markdown, découpage pour la synthèse vocale, flux SSE, typographie
  française, catalogue des assistants, normalisation des questions générées.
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
seulement pour les modèles qui l'acceptent) et la fonction `account`.

**pgTAP** (`supabase/tests/database`) : RLS sur toutes les tables, création du profil à
l'inscription, refus des comptes de moins de 15 ans, isolation entre comptes, profils enfants
(âge, nombre), contrôle parental réservé au titulaire, privilèges par colonne, synchronisation,
export RGPD, rôles et console d'administration (statistiques, changements de rôle, audit,
signalements).

## Base de données sans Docker

`scripts/test-db-local.sh` applique migrations, seed et tests sur un PostgreSQL ordinaire avec
pgTAP, grâce à `supabase/tests/local/supabase_shim.sql` qui reproduit le schéma `auth` et les rôles
de Supabase. Connexion par les variables `PG*` habituelles.

```bash
sudo apt-get install -y postgresql-16 postgresql-16-pgtap   # Debian / Ubuntu
sudo -u postgres createuser --superuser "$USER"
npm run db:test:local
```

Avec Docker et la CLI Supabase : `npm run db:test` (exécute `supabase test db`).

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
le sert, puis pilote Chromium sur un téléphone de 390×844 et contrôle chaque étape dans la base
avec la clé de service locale. Il crée un compte jetable (e-mail unique), le promeut
administrateur puis le supprime, et refuse toute URL d'API qui n'est pas locale.

```bash
npx supabase start
npx supabase functions serve          # dans un second terminal
npm run e2e:local                     # npm run e2e:local -- --skip-build : réutilise le dernier export
```

Les 20 vérifications : inscription (compte, profil « member », apprenant créés côté serveur),
onboarding, leçon et quiz synchronisés dans Postgres, profil enfant avec contrôles par défaut
protecteurs, code parent puis réglage enregistré côté serveur, mode enfant (AI CREATOR verrouillé,
création de cours bloquée), passerelle IA atteinte en mode enfant et adulte, sortie du mode enfant
(mauvais code refusé), console d'administration invisible pour un membre puis visible après
promotion, statistiques, réglage d'assistant enregistré et journalisé, déconnexion (session retirée
de l'appareil), connexion (mauvais mot de passe refusé, XP et profil enfant restaurés depuis le
serveur, code parent à recréer), export JSON, suppression du compte (utilisateur et données effacés,
journal d'audit anonymisé), aucune erreur JavaScript.

Sans `ANTHROPIC_API_KEY` dans l'environnement des fonctions, les étapes IA attendent le message
« IA non configurée » ; avec une clé, lancer `E2E_EXPECT_AI=on npm run e2e:local`.

Conditions de l'exécution du 7 décembre 2026 : images Docker officielles de Supabase pour
PostgreSQL 17, Auth (GoTrue), PostgREST et Kong. L'image du runtime Edge n'a pas pu être
téléchargée dans le conteneur (limite de Docker Hub) : les deux fonctions ont tourné directement
avec Deno 2.9.6 derrière un petit proxy local, et l'app a été construite avec
`E2E_APP_SUPABASE_URL` pointant sur ce proxy. Le code des fonctions est le même ; le runtime Edge
lui-même n'a pas été exercé.

## Non vérifié ici

- Appels réels à l'API Claude (pas de clé `ANTHROPIC_API_KEY` dans cet environnement) : qualité
  des réponses, streaming réel, modération par le modèle, agents de création de cours.
- Projet Supabase hébergé : déploiement des fonctions, runtime Edge, e-mails de confirmation et de
  réinitialisation du mot de passe (désactivés en local).
- Builds natifs signés et exécution sur appareils Android et iOS : trousseau, SQLite natif,
  reconnaissance vocale, notifications, retour haptique, appareil photo.
- Limite de temps quotidienne des profils enfants, téléchargement d'un cours du serveur pour le
  hors ligne, écrans d'administration des cours, signalements, matières et rôles (règles serveur
  testées par pgTAP).

## Intégration continue

`.github/workflows/khn-learn-ai.yml` (à la racine du dépôt) se lance à chaque pull request et à
chaque push sur `main` touchant `projects/khn-learn-ai/` : typecheck, ESLint, Jest, export des
bundles et recherche de secrets, vérification et tests Deno, puis migrations + seed + pgTAP sur
PostgreSQL 16. Le scénario de bout en bout n'y figure pas : il demande Docker et la pile Supabase.
