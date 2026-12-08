# État du projet

Mise à jour : 8 décembre 2026.

**En bref.** L'application est complète côté code : 40 écrans, backend Supabase (22 tables sous RLS),
passerelle IA à 8 assistants, mode hors ligne, contrôle parental, administration. Tout ce qui peut
s'exécuter sans compte externe a été vérifié : tests automatisés, parcours dans un navigateur, et
28 vérifications de bout en bout contre une pile Supabase locale complète (comptes et mot de passe
oublié, profils enfants et limite de temps, synchronisation et hors ligne, téléchargement de cours,
les 6 écrans d'administration, export et suppression de compte). Le projet Supabase hébergé (UE,
Paris) est créé : schéma, données initiales et les deux fonctions y sont déployés, puis vérifiés
depuis la base et le code stocké ; aucun appel HTTP réel n'a pu le tester depuis cet environnement
(accès réseau non accordé). Restent à faire avec vos accès : clé Anthropic (secret du projet
hébergé) puis validation des réponses réelles de l'IA, réglages Auth et SMTP du projet hébergé,
builds natifs signés et publication.

## Fonctionnalités

Légende : **Vérifié** = tests automatisés et/ou parcours exécuté ; **E2E** = parcours exécuté dans
l'application contre Supabase local, résultat contrôlé en base (`scripts/e2e-local.mjs`) ; **Codé** =
implémenté et testé avec des doubles (faux modèle, faux serveur), pas exécuté de bout en bout ;
**Absent** = non réalisé.

| Domaine | Fonctionnalité | État |
|---|---|---|
| Comptes | Inscription, connexion (refus d'un mauvais mot de passe), déconnexion, mode local sans compte | Vérifié : E2E + pgTAP |
| | Mot de passe oublié : e-mail, lien, nouveau mot de passe | Vérifié : E2E (e-mail capté par Mailpit en local) + Jest (limites d'envoi) ; SMTP de production à fournir |
| | Suppression du compte, export RGPD | Vérifié : E2E (données effacées en base, audit anonymisé) |
| Profils | Profil personnel, profils enfants (3–17 ans, 6 max), changement de profil | Vérifié : E2E + pgTAP |
| Enfants | Contrôle parental serveur, code parent, mode enfant (assistant et création de cours bloqués) | Vérifié : E2E + pgTAP + Deno |
| | Limite de temps quotidienne | Vérifié : E2E (horloge simulée : écran de fin après 15 min, levé par le code parent) |
| Apprentissage | 9 cours embarqués, leçons Markdown, lecture audio, progression | Vérifié (parcours complet clair/sombre) |
| | Quiz 5 types, correction détaillée, quiz intelligent (erreurs d'abord) | Vérifié |
| | XP, niveaux, séries, badges, objectif quotidien, rappel quotidien local | Vérifié (Jest, parcours) ; rappel : Codé (notification sur appareil) |
| Révision | Révision espacée, fiches et cartes depuis un cours | Vérifié |
| | Historique des examens blancs | Codé (les examens demandent l'IA) |
| Hors ligne | SQLite local, cours embarqués, progression hors ligne | Vérifié : E2E (leçon terminée sans réseau) + Jest |
| | Synchronisation : envoi (leçon, quiz, XP), envoi dès le retour du réseau, restauration à la connexion | Vérifié : E2E + pgTAP |
| | Téléchargement d'un cours du serveur pour le hors ligne | Vérifié : E2E (cours publié, téléchargé, relu sans réseau) |
| IA | Passerelle : authentification, profil, contrôle parental, quotas, message « IA non configurée » | Vérifié : E2E (sans clé) + 35 tests Deno |
| | 8 assistants, chat en streaming, pièces jointes (image, PDF, texte) | Codé (faux modèle en Deno, flux SSE en Jest) |
| | Création de cours par 4 agents, résumé, traduction, examen blanc corrigé, correction de réponse | Codé |
| | Modération entrée/sortie, protection des mineurs, mémoire pédagogique | Codé |
| | Assistant vocal (dictée + synthèse vocale) | Codé (demande un build natif) |
| | IA locale hors ligne | Absent (choix argumenté dans [AI.md](AI.md)) |
| Admin | Accès par rôle, statistiques, utilisateurs et rôles, assistants, matières, publication des cours, signalements, journal d'audit | Vérifié : E2E (6 écrans) + 25 tests pgTAP |
| Interface | Thèmes clair/sombre, 4 tailles de texte, accessibilité, téléphone, tablette, paysage | Vérifié (navigateur) |
| Langues | Français par défaut, anglais complet | Vérifié (parité testée) |
| Qualité | TypeScript strict, ESLint 0 avertissement, CI GitHub Actions | Vérifié localement ; CI : s'exécutera à la première pull request (ou au premier push sur `main`) |
| Déploiement | Projet Supabase hébergé (UE) : migrations, données initiales, fonctions `ai-gateway` et `account` | Vérifié depuis la base : schéma et données identiques au dépôt, RLS en lecture anonyme et avec deux comptes de test (transaction annulée), code des fonctions identique ; appels HTTP non testés |

Détail des tests et de leurs résultats : [TESTING.md](TESTING.md).

## Ce qu'il vous faut fournir

| Élément | Où l'obtenir | Ce qu'il débloque |
|---|---|---|
| Clé `ANTHROPIC_API_KEY` | console.anthropic.com, puis secret des Edge Functions du projet | Les 8 assistants et tous les outils IA |
| Réglages du projet Supabase hébergé (projet déjà créé) | Tableau de bord Supabase, voir [SETUP.md](SETUP.md) | Inscription et e-mails en production, premier administrateur |
| SMTP (ex. fournisseur d'e-mails transactionnels) | Au choix | E-mails d'inscription et de mot de passe en production |
| Compte Expo | expo.dev | Builds Android/iOS dans le cloud |
| Google Play Console / Apple Developer | play.google.com/console, developer.apple.com | Publication |
| Politique de confidentialité, CGU, page web de suppression de compte, contact support | Éditeur de l'application | Exigés par les stores ; aucune n'est rédigée |

Procédures : [SETUP.md](SETUP.md) (Supabase, secrets, premier administrateur) et
[RELEASE.md](RELEASE.md) (EAS, stores).

## Reste à faire

Par ordre de priorité :

1. **Finaliser le projet hébergé** : secret `ANTHROPIC_API_KEY`, réglages Auth (URL de redirection,
   mots de passe, confirmation d'e-mail), SMTP, premier administrateur ; puis relier l'application
   (`EXPO_PUBLIC_SUPABASE_URL`, clé publishable) et tester une inscription réelle depuis l'app.
2. **Valider l'IA avec une vraie clé** : latence, qualité pédagogique par âge, coût par action,
   comportement réel de la modération ; ajuster prompts, efforts et quotas.
3. **Builds natifs et appareils réels** : voix, notifications, appareil photo, trousseau, retour
   haptique, TalkBack et VoiceOver, hors ligne réel puis resynchronisation.
4. **Mises à jour à distance** : installer `expo-updates` (configuration déjà prête, voir RELEASE.md).
5. **Contenu** : 9 cours de démonstration seulement ; un catalogue officiel couvrant les programmes
   demande une production et une relecture pédagogique humaines (les outils d'administration et de
   création par IA sont prêts).
6. **Tests de bout en bout natifs** (Maestro ou Detox) : non mis en place (le scénario web
   `scripts/e2e-local.mjs` couvre les parcours connectés, pas les comportements natifs).
7. **Suivi des erreurs en production** : aucun service tiers intégré (choix de confidentialité) ;
   à décider.
8. **Performance de la base** : le conseiller Supabase signale 15 clés étrangères sans index et 5
   doubles politiques permissives ; sans effet au volume actuel, à traiter avant la montée en charge.
9. **Nouvelles clés API Supabase** : les fonctions lisent la clé legacy `SUPABASE_SERVICE_ROLE_KEY`,
   active sur le projet ; les migrer vers `SUPABASE_SECRET_KEYS` avant de désactiver les clés legacy.
10. Hors périmètre actuel : paiement ou abonnement, notifications push serveur, IA locale, langues
   au-delà du français et de l'anglais, numéros d'aide hors de France.

## Hypothèses retenues

- Marché de référence : France (majorité numérique à 15 ans, numéros d'aide 3114, 119, 3018, 112,
  niveaux primaire, collège, lycée, supérieur, adulte).
- Un compte appartient à une personne de 15 ans ou plus ; les enfants sont des profils sans
  identifiants rattachés au compte d'un parent.
- Fournisseur d'IA : Claude d'Anthropic, appelé uniquement par le serveur ; modèle réglable par
  assistant dans l'administration.
- Quotas par défaut : 30 messages par jour pour un enfant, 100 par assistant et par profil
  (EXAM 40, CREATOR 20), 200 requêtes et 2 millions de jetons par compte et par jour.
- Pas de publicité, pas de suivi tiers, données hébergées en UE.
- La version web sert d'aperçu et de démonstration (hors ligne limité aux écrans déjà ouverts) ;
  les cibles sont Android et iOS.

## Questions ouvertes

1. Pays visés au-delà de la France ? (âge minimal, numéros d'aide, programmes scolaires)
2. Modèle économique : gratuit, abonnement, licences pour écoles ? Il conditionne les quotas IA et
   l'éventuel paiement intégré.
3. Identité de l'éditeur (raison sociale, e-mail de support, domaine) pour les stores et les
   documents légaux ; les identifiants `com.khn.learnai` vous conviennent-ils ?
4. Public visé sur les stores : public général avec profils enfants gérés par les parents
   (configuration actuelle) ou catégorie Enfants / programme Familles, plus contraignants ?
