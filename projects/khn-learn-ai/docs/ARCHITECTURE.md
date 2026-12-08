# Architecture

## Vue d'ensemble

```
┌──────────────────────────── Application (Expo, React Native) ────────────────────────────┐
│ Écrans (expo-router)  →  hooks TanStack Query  →  services  →  SQLite (hors ligne)        │
│                                                     │                                      │
│                                                     ├── Supabase JS (Auth, RPC, tables)   │
│                                                     └── fetch SSE → Edge Function IA      │
└────────────────────────────────────────────────────────────────────────────────────────────┘
                      │ JWT de session                          │ JWT de session
                      ▼                                         ▼
┌──────────── Supabase ─────────────┐        ┌──────── Edge Functions (Deno) ────────┐
│ PostgreSQL : 22 tables, RLS       │◄───────│ ai-gateway : auth, quotas, contrôle   │
│ Auth (e-mail + mot de passe)      │ service│ parental, modération, mémoire, agents │
│ RPC : sync_push, sync_pull,       │  role  │ account : suppression du compte       │
│ export_my_data, admin_*           │        └───────────────┬───────────────────────┘
└───────────────────────────────────┘                        │ ANTHROPIC_API_KEY (serveur)
                                                             ▼
                                                     API Claude (Anthropic)
```

Principes :

- **Local d'abord.** Toute progression s'écrit dans SQLite puis se synchronise. L'application reste
  utilisable sans réseau et sans compte.
- **Aucun secret côté client.** L'application ne connaît que l'URL Supabase et la clé publique
  (publishable ou anon) ; la clé IA et la clé serveur Supabase (clé secrète, ou clé legacy service
  role) n'existent que dans les Edge Functions.
- **Le serveur décide.** Contrôle parental, quotas, rôles et visibilité des contenus sont appliqués
  par PostgreSQL (RLS, triggers, privilèges par colonne) et par la passerelle IA ; l'application
  ne fait qu'en refléter l'état.
- **Un contrat partagé.** `supabase/functions/_shared/contracts.ts` (schémas Zod) est importé par
  l'application (`@shared/contracts`) et par les Edge Functions : mêmes types, même validation.

## Arborescence

```
projects/khn-learn-ai/
├── app.config.ts            Configuration Expo (identifiants, permissions, plugins)
├── eas.json                 Profils de build et de soumission EAS
├── assets/images/           Icônes, splash, favicon (générés par scripts/generate-icons.mjs)
├── locales/                 Nom de l'app et textes de permission natifs (fr, en)
├── src/
│   ├── app/                 Écrans (expo-router) : (auth), onboarding, (app)/(tabs), admin…
│   ├── components/          ui (design system), learning, ai, family, admin
│   ├── content/starter/     9 cours officiels embarqués (hors ligne) + génération du seed SQL
│   ├── db/                  SQLite : schéma, dépôts (learning, revision, people…), synchronisation
│   ├── domain/              Logique pure testée : quiz, SRS, gamification, âge, PIN, validation
│   ├── hooks/               Requêtes TanStack Query, chat, accès aux outils, suivi du temps
│   ├── i18n/                i18next typé, fr (défaut) + en, synchro avec la langue du système
│   ├── lib/                 Supabase, stockage sécurisé, SSE, Markdown, voix, typographie
│   ├── providers/           SessionProvider : session, profil actif, mode enfant
│   ├── services/            Accès réseau et cas d'usage (auth, ai, sync, family, admin…)
│   ├── stores/              Zustand : réglages, session, examen en cours
│   └── theme/               Jetons (couleurs, typographie, espacements), thèmes clair/sombre
├── supabase/
│   ├── migrations/          Schéma, sécurité (RLS, privilèges), RPC, console d'administration,
│   │                        correctifs des alertes Supabase (search_path, index, politiques)
│   ├── functions/           ai-gateway, account, _shared (contrats, HTTP, normalisation, clé serveur)
│   ├── tests/database/      Tests pgTAP (sécurité, administration)
│   └── seed.sql             Matières, configuration des assistants, cours officiels
└── scripts/                 Tests base de données (dont matrice d'accès RLS), génération du seed
                             et des icônes, E2E local, clés serveur des fonctions
```

## Navigation

| Groupe | Écrans |
|---|---|
| `(auth)` | Accueil (connexion, inscription, mode local), connexion, inscription, mot de passe oublié |
| `onboarding` | Prénom (et année de naissance pour un compte), niveau, objectifs, objectif quotidien |
| `(app)/(tabs)` | Accueil, Cours, Assistants, Réviser, Profil |
| `(app)` | Cours, leçon, quiz, révision du jour, fiche, paquet de cartes, examen blanc, chat, voix, outils IA (créer un cours, résumer, traduire), profils et contrôle parental, code parent, badges, réglages (mémoire, confidentialité), signalement |
| `(app)/admin` | Tableau de bord, utilisateurs, cours, signalements, assistants, matières |

`src/app/_layout.tsx` n'ouvre qu'un groupe à la fois (`Stack.Protected`) : authentification,
onboarding ou application, selon l'état de session. Les écrans d'administration vérifient le rôle,
et le serveur le revérifie à chaque appel.

## Flux de données

**Lecture.** Les hooks de `src/hooks/queries.ts` lisent SQLite (catalogue, progression, révision).
En ligne avec un backend, la liste des cours publiés (officiels + cours IA du compte) est rafraîchie
dans SQLite ; le contenu d'un cours se télécharge à la demande.

**Écriture.** Une action (leçon terminée, quiz, carte révisée) écrit dans SQLite, marque la ligne
« sale » et programme une synchronisation (4 s plus tard, une seule à la fois). Détails :
[OFFLINE.md](OFFLINE.md).

**IA.** `src/services/ai.ts` appelle la fonction `ai-gateway` avec le JWT de session. Le chat est
diffusé en *server-sent events* (`expo/fetch` expose le flux sur Android et iOS) ; les autres
actions renvoient du JSON validé par les schémas partagés. Détails : [AI.md](AI.md).

**Session.** Supabase Auth ; sur mobile la session est chiffrée (AES-CTR) avec une clé conservée
dans le trousseau du système (`expo-secure-store`). Le profil actif (adulte ou enfant) est choisi
localement et chaque requête serveur vérifie qu'il appartient bien au compte.

## Choix techniques

| Besoin | Choix | Raison |
|---|---|---|
| Application | Expo SDK 58, React Native 0.88, expo-router | Android + iOS (+ web) depuis un seul code, builds cloud EAS |
| Rendu | React Compiler, Reanimated 4 | Mémoïsation automatique, animations sur le thread UI |
| Données serveur | Supabase (PostgreSQL, Auth, Edge Functions) | SQL + RLS pour la sécurité des données d'enfants, hébergement UE possible |
| Hors ligne | expo-sqlite | Base relationnelle locale, mêmes notions que le serveur |
| État | TanStack Query (données), Zustand (réglages) | Cache, invalidation et persistance simples |
| Validation | Zod (partagé app / serveur) | Un seul contrat pour les entrées et sorties IA |
| IA | API Claude via `@anthropic-ai/sdk`, côté serveur | Clé protégée, sorties structurées validées, streaming |
| i18n | i18next typé | Clés vérifiées à la compilation, parité fr/en testée |
| Typographie | Plus Jakarta Sans | Lisible pour tous les âges, chiffres clairs |

## Design system

- Jetons dans `src/theme/tokens.ts` : couleurs, rayons, espacements, échelle typographique.
- Thèmes clair et sombre (`src/theme/themes.ts`) choisis par le système ou dans les réglages ;
  les contrastes texte/fond sont vérifiés par des tests (`src/theme/__tests__`).
- Quatre tailles de texte dans les réglages (petite à très grande), cumulées avec la taille du système.
- Composants dans `src/components/ui` : `Text`, `Button`, `Card`, `ListItem`, `Banner`,
  `SegmentedControl`, `ToggleRow`, `TextField`, `ProgressBar`, `ProgressRing`, `Markdown`…
  Boutons standard et lignes de liste d'au moins 48 pt de haut, rôles et libellés d'accessibilité,
  retour haptique optionnel, animations réduites si le système le demande.
