# Sécurité et protection des données

Principe : **refus par défaut côté serveur**. L'application affiche l'état des droits ; PostgreSQL
et les Edge Functions les appliquent.

## Secrets

| Secret | Où il vit | Jamais |
|---|---|---|
| `ANTHROPIC_API_KEY` | Secrets des Edge Functions (`supabase secrets set`) | Dans l'app, le dépôt, `.env.local` de l'app |
| Clé serveur Supabase : clé secrète (`SUPABASE_SECRET_KEYS`) ou clé legacy service role | Injectée par la plateforme dans les Edge Functions | Idem |
| `AI_SIGNING_SECRET` (optionnel) | Secrets des Edge Functions | Idem |

L'application ne contient que `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` (clé
publishable ou `anon`), publiques par nature et limitées par RLS. `app.config.ts` arrête le build si
cette variable contient une clé secrète (`sb_secret_…`) ou un JWT `service_role`. La CI exporte les
bundles Android, iOS et web et échoue si l'un d'eux contient le SDK Anthropic, une clé `sk-ant-`,
`ANTHROPIC_API_KEY`, `SUPABASE_SECRET_KEYS` ou `service_role` ; elle vérifie aussi que le build
refuse une clé secrète. Le préfixe `sb_secret_` seul ne peut pas être cherché dans les bundles :
supabase-js le contient (reconnaissance du format des clés).
`.env*.local` est ignoré par git ; `app.config.ts` et `src/lib/env.ts` rappellent la règle.

## Authentification

- Supabase Auth, e-mail et mot de passe : 10 caractères minimum avec minuscules, majuscules et
  chiffres (règle identique dans l'app et dans la configuration Auth).
- Titulaire d'un compte : **15 ans minimum** (majorité numérique en France, RGPD art. 8), vérifié
  dans l'app et par le trigger `handle_new_user` (refus `account_holder_too_young`).
- Session sur mobile : chiffrée en AES avec une clé aléatoire conservée dans le trousseau du système
  (Keychain / Keystore via `expo-secure-store`). Sur le web : stockage du navigateur.
- Déconnexion : envoi des modifications en attente, puis effacement des données locales du compte.

## Rôles

| Rôle | Droits |
|---|---|
| `member` | Ses données et celles de ses profils enfants |
| `moderator` | + signalements, statut (publication, archivage) des cours officiels et des cours signalés |
| `admin` | + utilisateurs et rôles, configuration des assistants, matières, cours officiels, statistiques |

Les fonctions `is_admin()` / `is_staff()` lisent le rôle en base, jamais une donnée du client.
`admin_set_role` refuse qu'un administrateur se rétrograde lui-même. Changements de rôle,
de configuration IA, de matières, de statut de cours et décisions de signalement sont écrits dans
`admin_audit_log` par des triggers ; l'auteur vient de la session, jamais du client.

## Base de données

- RLS activé sur les **22 tables** du schéma `public` (vérifié par un test pgTAP), **42 politiques** (comptées dans `pg_policies` après application des 4 migrations).
- Privilèges accordés table par table et colonne par colonne : un membre ne peut pas modifier son
  rôle, le propriétaire d'un profil ni la configuration d'un autre compte, même avec la clé anonyme.
- Conversations, messages, consommation IA et journaux de modération : lecture seule pour le
  propriétaire, écriture uniquement par la passerelle IA (service role).
- Contraintes `CHECK` sur les longueurs, bornes et énumérations ; triggers de cohérence (âge,
  nombre de profils enfants, contrôle parental rattaché au bon compte).
- Fonctions `security definer` avec `search_path` vide.
- 78 assertions pgTAP couvrent l'isolation entre comptes, les profils enfants, les rôles et la
  console d'administration ([TESTING.md](TESTING.md)).

## Protection des enfants

- Un enfant n'a ni e-mail ni mot de passe : c'est un profil (3 à 17 ans, 6 au plus) du compte parent.
- Contrôle parental par enfant, modifiable par le seul titulaire du compte et appliqué **par le
  serveur** : IA activée ou non, assistants autorisés (AI CREATOR exclu par défaut), messages IA par
  jour (30 par défaut), création de cours (désactivée par défaut), envoi d'images et de documents
  (désactivé par défaut), temps d'utilisation quotidien.
- Code parent de 4 à 6 chiffres pour quitter le mode enfant ou ouvrir les réglages parentaux sur l'appareil : haché (SHA-256 salé) dans le trousseau,
  5 essais puis blocages de 1, 5, 15 puis 60 minutes. En mode enfant, si aucun code n'existe sur
  l'appareil, c'est le mot de passe du compte qui est demandé (un enfant ne peut pas créer le code).
  Ce code protège l'appareil ; les règles ci-dessus restent appliquées par le serveur.
- Limite de temps quotidienne : écran de pause en mode enfant, levé par le code parent.
- IA pour les mineurs : modération de chaque entrée et de chaque sortie, échec fermé, règles de
  sécurité renforcées dans les prompts, message de soutien avec numéros d'aide en cas de détresse
  ([AI.md](AI.md)).
- Aucune publicité, aucun SDK d'analyse ou de suivi tiers.

## Validation et erreurs

- Entrées IA validées par des schémas Zod partagés, taille des corps limitée par action, sorties du
  modèle revalidées et bornées avant stockage.
- Cours générés : jeton HMAC de relecture obligatoire pour l'enregistrement.
- Erreurs renvoyées sous forme de codes génériques avec identifiant de requête ; aucune trace interne
  ni message du fournisseur n'est transmis au client.
- Signalement de contenu (cours, leçon, question, message IA) depuis l'application, traité par
  les modérateurs.

## Edge Functions et `verify_jwt`

`ai-gateway` et `account` sont déployées avec `verify_jwt: false` (`supabase/config.jsonc`) : chaque
fonction vérifie elle-même le jeton avec `auth.getUser` (compatible avec les clés de signature
asymétriques et les clés publishable) et doit répondre aux requêtes CORS `OPTIONS`, qui n'ont pas de
jeton. Aucune action n'est exécutée sans utilisateur authentifié.

## Données personnelles (RGPD)

- **Export** : Réglages > Confidentialité > Exporter (RPC `export_my_data`, seulement les lignes
  du compte, fichier JSON partagé par l'utilisateur).
- **Suppression** : Réglages > Confidentialité > Supprimer le compte (mot de confirmation), via la
  fonction `account` : suppression de l'utilisateur Auth, puis de toutes ses données en cascade.
- **Mémoire pédagogique** : désactivable par profil, consultable, modifiable, effaçable.
- **Minimisation** : pas d'e-mail pour les enfants, extraits de modération limités à 120 caractères,
  aucun audio envoyé au serveur de l'application (la dictée est transcrite par le service vocal
  d'Apple ou de Google, seul le texte est transmis).
- **Sous-traitant IA** : les messages, documents et images envoyés aux assistants sont transmis à
  l'API d'Anthropic. La politique de confidentialité et les fiches des stores doivent l'indiquer
  ([RELEASE.md](RELEASE.md)).
- Hébergement Supabase recommandé dans une région de l'UE.

## Limites connues

- Le code parent et la limite de temps sont des protections de l'appareil : un enfant qui connaît
  le mot de passe du compte parent peut les contourner (le contrôle parental serveur reste actif).
- Les numéros d'aide intégrés aux réponses sont ceux de la France (3114, 119, 3018, 112).
- La modération repose sur un classifieur IA : elle réduit le risque sans le supprimer ; les
  signalements et le journal de modération permettent une revue humaine.
