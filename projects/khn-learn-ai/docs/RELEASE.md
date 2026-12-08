# Builds et publication (Android, iOS)

Les builds se font dans le cloud avec EAS : ni Android Studio ni Xcode ne sont nécessaires, un
navigateur et un terminal suffisent. Les commandes utilisent `npx eas-cli@latest` (vérifiées sur
eas-cli 28.2).

## Comptes nécessaires

| Compte | Pour | Coût |
|---|---|---|
| Expo (expo.dev) | Builds EAS, mises à jour | Offre gratuite suffisante pour démarrer |
| Google Play Console | Publication Android | 25 $ une fois |
| Apple Developer Program | TestFlight, App Store | 99 $ par an |

## 1. Projet EAS

```bash
cd projects/khn-learn-ai
npx eas-cli@latest login
npx eas-cli@latest init          # crée le projet et affiche son identifiant (projectId)
```

`app.config.ts` lit l'identifiant dans `EAS_PROJECT_ID`. Comme `eas init` ne peut pas modifier une
configuration dynamique, le plus simple est d'y écrire l'identifiant (il n'est pas secret) :

```ts
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID ?? '<projectId>';
```

## 2. Variables d'environnement des builds

Chaque profil de `eas.json` utilise l'environnement EAS du même nom (`development`, `preview`,
`production`). Y déclarer l'URL et la clé publique Supabase (publishable, ou `anon`), en visibilité
`plaintext` :

```bash
for env in development preview production; do
  npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co \
    --environment $env --visibility plaintext --scope project --non-interactive
  npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <clé-publishable> \
    --environment $env --visibility plaintext --scope project --non-interactive
done
```

Aucun secret ne doit être déclaré ici : la clé IA reste dans les secrets Supabase. Le build échoue si
`EXPO_PUBLIC_SUPABASE_ANON_KEY` contient une clé secrète ou `service_role`.

## 3. Profils de build

| Profil | Sortie | Usage |
|---|---|---|
| `development` | Application « KHN Learn AI (dev) », client de développement | Tester les modules natifs (voix, notifications) avec `npx expo start` |
| `preview` | APK Android / build iOS interne | Testeurs, installation directe |
| `production` | AAB Android, IPA iOS ; numéro de build incrémenté automatiquement | Stores |

```bash
npx eas-cli@latest build --profile preview --platform android      # APK à partager
npx eas-cli@latest build --profile production --platform all        # AAB + IPA
```

Pour un iPhone de test (profil `preview` ou `development`), enregistrer d'abord l'appareil :
`npx eas-cli@latest device:create`. EAS crée et conserve certificats et profils de provisionnement.

## 4. Google Play

1. Play Console : créer l'application « KHN LEARN AI », langue par défaut français.
2. Renseigner : fiche du store (textes, icône 512 px, captures téléphone et tablette), politique de
   confidentialité (URL), **sécurité des données**, classification du contenu, **public cible**.
   Si le public cible inclut des moins de 13 ans, le programme *Familles* s'applique (pas de
   publicité ni de SDK non certifié : l'application n'en contient aucun).
3. Suppression de compte : Google demande, en plus du bouton dans l'application (présent), une
   **page web** permettant de demander la suppression du compte.
4. Premier AAB : l'envoyer **manuellement** dans un test interne (Google n'autorise pas l'API avant
   ce premier envoi).
5. Ensuite : créer un compte de service Google Cloud avec accès à la Play Console, puis
   `npx eas-cli@latest submit --platform android --profile production` (piste `internal` dans
   `eas.json`), et promouvoir vers la production depuis la console.

## 5. App Store

1. App Store Connect : créer l'app avec l'identifiant `com.khn.learnai`.
2. `npx eas-cli@latest build --profile production --platform ios` puis
   `npx eas-cli@latest submit --platform ios --profile production` : le build arrive dans TestFlight.
3. Renseigner : confidentialité (« étiquettes nutritionnelles »), classification par âge, URL de la
   politique de confidentialité et du support, informations de connexion d'un compte de démonstration
   pour la revue Apple.
4. Points de revue déjà couverts : suppression du compte dans l'application, modération et
   signalement des contenus générés, pas de connexion tierce (Sign in with Apple non requis).
5. Catégorie Enfants : facultative et plus stricte (barrière parentale pour les liens externes,
   aucune analyse tierce). L'application actuelle vise le public général avec profils enfants
   gérés par les parents.
6. Chiffrement : `ITSAppUsesNonExemptEncryption` est à `false` (HTTPS et chiffrement local de la
   session uniquement) ; à confirmer lors de la déclaration d'exportation.

## 6. Contenu des déclarations de confidentialité

| Donnée | Collectée | Usage |
|---|---|---|
| E-mail, mot de passe (haché par Supabase) | Titulaire du compte | Authentification |
| Prénom, année de naissance, niveau | Titulaire et profils enfants | Adaptation pédagogique, protections selon l'âge |
| Progression, quiz, révisions, mémoire pédagogique | Oui | Fonctionnement de l'app, synchronisation |
| Messages, images, documents envoyés à l'IA | Oui | Réponses des assistants (transmis à Anthropic, sous-traitant) |
| Voix | Non par l'application : la dictée est transcrite par le service vocal d'Apple ou de Google | Tuteur vocal (seul le texte est envoyé) |
| Publicité, suivi, analyse tierce | Non | — |

## 7. Mises à jour sans passer par les stores (EAS Update)

Les canaux (`development`, `preview`, `production`) et `runtimeVersion` (version de l'app) sont
déjà configurés, et l'URL de mise à jour est ajoutée dès que l'identifiant EAS est connu. Il reste à
installer le module natif, puis à refaire un build :

```bash
npx expo install expo-updates
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest update --channel production --message "Correctif"
```

Une mise à jour ne peut modifier que le JavaScript et les assets ; tout changement natif (module,
permission, icône) demande un nouveau build et une nouvelle version.

## 8. Avant chaque version

- `npm run check`, `npm run functions:test`, `npm run db:test:local` (ou la CI au vert).
- Migrations appliquées au projet hébergé (`npx supabase db push`) **avant** la sortie de l'app.
- Augmenter `version` dans `app.config.ts` pour une nouvelle version visible (le numéro de build
  est géré par EAS).
- Icônes : `node scripts/generate-icons.mjs` si la marque change.
