# Installation et configuration

Trois niveaux, du plus simple au complet :

| Niveau | Ce qui fonctionne | Ce qu'il faut |
|---|---|---|
| 1. Mode local | Cours inclus, leçons, quiz, révision, progression, badges, rappels, profils sur l'appareil | Node.js + npm |
| 2. Supabase local | + comptes, profils enfants, contrôle parental côté serveur, synchronisation, administration, catalogue serveur | Docker + Supabase CLI (inclus en dépendance) |
| 3. IA | + 8 assistants, outils IA, création de cours, examen blanc, mémoire pédagogique | Clé `ANTHROPIC_API_KEY` |

## 1. Mode local

Prérequis : Node.js **22.18 ou plus** (le script `seed:generate` exécute du TypeScript avec Node), npm.

```bash
cd projects/khn-learn-ai
npm install
npx expo start
```

- `w` : version web (navigateur), utile pour un premier aperçu.
- `a` / `i` : émulateur Android / simulateur iOS. La reconnaissance vocale et les notifications
  demandent un *development build* (voir plus bas) : Expo Go ne contient pas ces modules.

Sans fichier `.env.local`, l'application démarre en mode local (bandeau « Mode local » sur l'accueil).

## 2. Backend Supabase en local

Prérequis : Docker en marche. La CLI Supabase et Deno sont des dépendances npm du projet
(`npx supabase`, `npx deno`).

```bash
npm run db:start                     # supabase start : Postgres, Auth, API, Studio, Edge runtime, Mailpit
npm run db:reset                     # migrations + seed (matières, assistants, 9 cours officiels)
npx supabase status                  # affiche API URL et anon key
```

En local, aucun e-mail ne part : ils sont captés par Mailpit (`http://127.0.0.1:54324`), où l'on
ouvre par exemple le lien « mot de passe oublié ».

Créer `.env.local` (ignoré par git) à partir de `.env.example` :

```bash
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key affichée par supabase status>
```

Sur un téléphone physique, remplacer `127.0.0.1` par l'adresse IP de l'ordinateur sur le réseau local.
Relancer `npx expo start` après toute modification de `.env.local`.

Les valeurs `EXPO_PUBLIC_*` sont **publiques** : elles sont compilées dans l'application. Seules l'URL
et la clé anonyme (protégée par les politiques RLS) y ont leur place.

### Passerelle IA en local

Les secrets des Edge Functions vont dans un fichier **séparé et ignoré par git** :

```bash
# supabase/functions/.env.local  (le motif .env*.local est ignoré par git)
ANTHROPIC_API_KEY=sk-ant-...
```

```bash
npx supabase functions serve --env-file supabase/functions/.env.local
```

Ne pas utiliser `supabase/functions/.env` : ce nom n'est **pas** ignoré par git.

Variables optionnelles de la passerelle :

| Variable | Défaut | Rôle |
|---|---|---|
| `ANTHROPIC_API_KEY` | aucune | Sans elle, les actions IA répondent `ai_not_configured` (l'app l'affiche clairement) |
| `AI_SIGNING_SECRET` | clé serveur Supabase | Secret HMAC des jetons de relecture des cours générés. Un secret dédié est préférable : changer de clé serveur invalide les jetons en cours (valables 2 h) |
| `AI_OWNER_DAILY_REQUESTS` | 200 | Requêtes IA par compte (tous profils) sur 24 h glissantes |
| `AI_OWNER_DAILY_TOKENS` | 2 000 000 | Jetons (entrée + sortie) par compte sur 24 h glissantes |
| `AI_UTILITY_MODEL` | `claude-haiku-5-5` | Modèle de la modération et de la mémoire pédagogique |

`SUPABASE_URL` et la clé serveur sont injectées par la plateforme. Les fonctions prennent la clé
secrète par défaut de `SUPABASE_SECRET_KEYS` et, à défaut, la clé legacy `SUPABASE_SERVICE_ROLE_KEY`
(la seule que fournit le runtime Edge local). Sans l'une ou l'autre, elles refusent de démarrer.

## 3. Projet Supabase hébergé

Choisir une région de l'Union européenne (données d'élèves, RGPD).

**Projet déjà créé (8 décembre 2026).** Un projet existe sur le compte du propriétaire : région
`eu-west-3` (Paris), offre gratuite. Il contient les 6 migrations, avec un historique aligné sur les
fichiers de `supabase/migrations` (un `db push` n'appliquera que les migrations nouvelles), les
données initiales et les fonctions `ai-gateway` et `account`. Sa référence, son URL et ses clés
restent hors de ce dépôt public : tableau de bord Supabase, *Settings* > *API Keys*.
Vérifications faites : [TESTING.md](TESTING.md#projet-supabase-hébergé). Restent à régler dans le
tableau de bord : le secret `ANTHROPIC_API_KEY`, les réglages Auth, le SMTP et le premier
administrateur (ci-dessous).

Pour un nouveau projet, ou pour redéployer depuis un ordinateur :

```bash
npx supabase login
npx supabase link --project-ref <ref-du-projet>
npx supabase db push --include-seed          # migrations + seed au premier déploiement
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase functions deploy ai-gateway
npx supabase functions deploy account
```

Sans ordinateur, le secret se règle dans le tableau de bord : *Edge Functions* > *Secrets*, nom
`ANTHROPIC_API_KEY` (Supabase n'exige pas de redéploiement). Tant qu'il manque, la passerelle répond
`503 ai_not_configured` et l'application affiche que l'IA n'est pas configurée.

Clés API : le projet expose une clé publishable et la clé legacy `anon` ; les clés legacy y sont
donc actives. Les fonctions acceptent les deux formats de clé serveur (ci-dessus). Avant de
désactiver les clés legacy (*Settings* > *API Keys*), deux conditions :

1. une clé secrète figure dans *Settings* > *API Keys* (sinon les fonctions ne démarrent plus) ;
2. la version publiée de l'application a été construite avec la clé publishable dans
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` : une version construite avec la clé `anon` ne joindrait plus le
   serveur.

Le build (`app.config.ts`) refuse une clé secrète ou `service_role` dans cette variable.

`supabase/config.jsonc` déclare les deux fonctions avec `verify_jwt: false` : elles vérifient
elles-mêmes le jeton (`auth.getUser`) et répondent aux requêtes CORS `OPTIONS`
(voir [SECURITY.md](SECURITY.md)).

Le seed ne contient que des données publiques : matières, configuration des assistants, 9 cours
officiels. Il peut être rejoué sans risque (`on conflict`).

### Réglages Auth (tableau de bord Supabase)

`supabase/config.jsonc` ne s'applique qu'au Supabase local. Sur le projet hébergé :

- **URL Configuration** : *Site URL* `khnlearnai://` ; *Redirect URLs* `khnlearnai://**` (lien de
  réinitialisation du mot de passe `khnlearnai://reset-password`). Pour un development build ou
  Expo Go, ajouter aussi l'URL `exp://…/--/reset-password` affichée par Expo, puis la retirer avant
  la mise en production.
- **Mots de passe** : 10 caractères minimum, minuscules, majuscules et chiffres (même règle que
  l'application, `src/domain/validation.ts`).
- **Confirmation d'e-mail** : activée par défaut sur un projet hébergé, à laisser activée
  (désactivée en local pour les tests) ; après l'inscription, l'application demande de confirmer
  l'adresse avant la connexion.
- **SMTP** : sans SMTP personnalisé, Supabase n'envoie les e-mails d'Auth qu'aux adresses des
  membres de l'équipe de l'organisation, et seulement quelques-uns par heure. Toute autre adresse
  est refusée à l'inscription (`email_address_not_authorized` ; l'application affiche « Le serveur
  n'envoie pas encore d'e-mails à cette adresse ») et ne reçoit pas le lien de réinitialisation.
  Avant d'ouvrir l'inscription : créer un compte chez un fournisseur d'e-mails compatible SMTP
  (Brevo, Resend, Postmark, AWS SES…), puis saisir hôte, port, utilisateur, mot de passe et
  adresse d'expédition dans la page SMTP des réglages *Authentication* du tableau de bord.

`npx supabase config push` peut appliquer ces réglages depuis `config.jsonc`, mais ce fichier contient
des URL de développement (`exp://**`, `localhost`) : vérifier d'abord avec `npx supabase config diff`.

### Premier administrateur

Le rôle d'un profil n'est modifiable ni par l'utilisateur (privilèges par colonne), ni par l'API
publique. Le premier administrateur se désigne dans l'éditeur SQL du tableau de bord :

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'adresse@exemple.fr');
```

Les suivants se gèrent dans l'application : Profil > Administration > Utilisateurs (un
administrateur ne peut pas se rétrograder lui-même ; chaque changement est journalisé).

### Application reliée au projet hébergé

`.env.local` (développement) ou variables EAS (builds, voir [RELEASE.md](RELEASE.md)) :

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<ref-du-projet>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<clé anon ou publishable>
```

## Development build (fonctions natives)

```bash
npx expo run:android        # Android Studio + SDK requis
npx expo run:ios            # macOS + Xcode requis
# ou, sans outillage natif local :
npx eas-cli@latest build --profile development --platform android
```

Le profil `development` produit l'application « KHN Learn AI (dev) » (identifiant `com.khn.learnai.dev`),
installable à côté de la version de production.

## Commandes utiles

| Commande | Effet |
|---|---|
| `npm run check` | TypeScript + ESLint + Jest |
| `npm run functions:check` / `functions:test` | Types et tests des Edge Functions (Deno) |
| `npm run db:test` | Tests pgTAP sur le Supabase local (Docker) |
| `npm run db:test:local` | Migrations + seed + pgTAP sur un PostgreSQL simple (sans Docker) |
| `npm run e2e:local` | Parcours connectés de bout en bout contre le Supabase local (Playwright), voir [TESTING.md](TESTING.md) |
| `npm run db:types` | Régénère les types TypeScript de la base (Supabase local démarré) |
| `npm run seed:generate` | Régénère le bloc des cours officiels de `supabase/seed.sql` depuis `src/content/starter` |
| `node scripts/generate-icons.mjs` | Régénère icônes, splash, favicon et icône de notification (Playwright) |
