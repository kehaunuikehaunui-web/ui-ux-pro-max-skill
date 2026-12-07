# KHN LEARN AI

Application mobile éducative (Android, iOS, et web en complément) pour tous les âges : cours scolaires et
professionnels, quiz, examens blancs, révision, et huit assistants IA spécialisés qui travaillent
ensemble. Interface en français par défaut (anglais inclus), thèmes clair et sombre, fonctionnement
hors ligne, profils enfants protégés par un contrôle parental.

![Aperçu, thème clair](docs/screenshots/overview-light.png)
![Aperçu, thème sombre](docs/screenshots/overview-dark.png)

## Ce que fait l'application

| Domaine | Fonctionnalités |
|---|---|
| Comptes | Inscription / connexion e-mail, réinitialisation du mot de passe, mode local sans compte, suppression de compte |
| Profils | Profil personnel + profils enfants (sans e-mail), contrôle parental par code, mode enfant |
| Apprentissage | Bibliothèque (9 cours inclus, hors ligne), leçons, quiz (5 types de questions), quiz intelligent (erreurs en priorité), progression, XP, séries, badges, objectif quotidien, rappel quotidien |
| Révision | Fiches de révision, cartes mémoire à répétition espacée, historique des examens |
| IA | AI TEACHER, AI MATH, AI LANGUAGE, AI SCIENCE, AI CODING, AI EXAM, AI CREATOR, AI VOICE ; chat en streaming, voix, analyse d'images et de PDF, création de cours par 4 agents, résumé de documents, traduction pédagogique, examen blanc chronométré et corrigé, correction détaillée, mémoire pédagogique visible et effaçable |
| Administration | Statistiques, utilisateurs et rôles, publication des cours officiels, signalements, réglages des assistants (modèle, effort, quotas), matières, journal d'audit |

## Démarrage rapide

Prérequis : Node.js 22+, npm.

```bash
cd projects/khn-learn-ai
npm install
npx expo start          # puis : a (Android), i (iOS), w (web)
```

Sans configuration, l'application démarre en **mode local** : cours inclus, quiz, révision et
progression fonctionnent sur l'appareil ; les comptes et l'IA demandent un serveur. Pour le mode
complet (Supabase + passerelle IA), suivre [docs/SETUP.md](docs/SETUP.md).

Certaines fonctions natives (reconnaissance vocale, notifications) demandent un *development build*
(`npx expo run:android` / `npx expo run:ios`, ou `eas build --profile development`) : elles ne sont pas
incluses dans Expo Go.

## Vérifications

```bash
npm run check             # TypeScript + ESLint + Jest
npm run functions:check   # types des Edge Functions (Deno)
npm run functions:test    # tests de la passerelle IA et du compte (Deno)
npm run db:test:local     # migrations + seed + tests pgTAP sur un PostgreSQL local
npx expo export --platform android --platform ios --platform web   # bundles de production
npm run e2e:local         # parcours connectés contre Supabase local (Docker + Playwright)
```

Détails et résultats : [docs/TESTING.md](docs/TESTING.md). Le workflow
`.github/workflows/khn-learn-ai.yml` exécute ces vérifications, sauf le scénario de bout en bout, à
chaque pull request et à chaque push sur `main`.

## Documentation

| Document | Contenu |
|---|---|
| [docs/STATUS.md](docs/STATUS.md) | État du projet : terminé, testé, reste à faire, hypothèses |
| [docs/SETUP.md](docs/SETUP.md) | Installation, Supabase local et hébergé, secrets, premier administrateur |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Organisation du code, flux de données, choix techniques |
| [docs/AI.md](docs/AI.md) | Passerelle IA, assistants, agents, quotas, modération, mémoire, IA locale |
| [docs/SECURITY.md](docs/SECURITY.md) | Modèle de sécurité, RLS, protection des enfants, secrets |
| [docs/OFFLINE.md](docs/OFFLINE.md) | Stockage SQLite, contenus hors ligne, synchronisation |
| [docs/TESTING.md](docs/TESTING.md) | Suites de tests, banc PostgreSQL local, QA dans le navigateur |
| [docs/RELEASE.md](docs/RELEASE.md) | Builds EAS, publication Google Play et App Store |

## Pile technique

Expo SDK 58 (React Native 0.88, React 19, Expo Router, React Compiler), TypeScript strict,
TanStack Query, Zustand, expo-sqlite, i18next ; Supabase (PostgreSQL, Auth, RLS, Edge Functions Deno) ;
API Claude via le SDK Anthropic, uniquement côté serveur.
