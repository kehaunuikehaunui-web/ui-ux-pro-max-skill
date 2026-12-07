# Intelligence artificielle

Toute l'IA passe par une seule Edge Function, `ai-gateway`. L'application n'appelle jamais un
fournisseur d'IA directement et ne détient aucune clé.

> État : le code de la passerelle est couvert par 35 tests Deno (avec un faux modèle). Les appels réels
> à l'API Claude n'ont **pas** été exécutés dans cet environnement faute de clé `ANTHROPIC_API_KEY` :
> voir [STATUS.md](STATUS.md).

## Chemin d'une requête

1. **Authentification** : JWT de session vérifié par `auth.getUser`.
2. **Taille et format** : corps limité par action (16 Mo pour le chat avec pièces jointes, 300 ko par
   défaut), validé par les schémas Zod partagés (`_shared/contracts.ts`).
3. **Contexte** : profil, profil apprenant (doit appartenir au compte), contrôle parental,
   configuration de l'assistant, consommation des dernières 24 h, mémoire pédagogique.
4. **Accès** (`policy.ts`, fonctions pures testées), dans cet ordre : profil supprimé, assistant
   désactivé par l'administration ; pour un enfant : IA coupée par le parent, création de cours non
   autorisée, assistant non autorisé, envoi de fichiers non autorisé ; puis quotas (enfant,
   assistant, compte).
5. **Modération de l'entrée**, puis appel du modèle, nettoyage déterministe de la sortie
   (`sanitize.ts`), **modération de la sortie** pour les mineurs.
6. **Journalisation** de la consommation (`ai_usage`) et des décisions de modération
   (`moderation_events`), puis, pour le chat, extraction éventuelle de mémoire en arrière-plan.

## Les 8 assistants

Valeurs par défaut (migration `admin_console`), modifiables par un administrateur dans
Administration > Assistants : activation, modèle, effort, limite quotidienne.

| Assistant | Rôle | Effort | Limite / jour / profil |
|---|---|---|---|
| AI TEACHER | Tuteur général, explications pas à pas | low | 100 |
| AI MATH | Mathématiques : étapes numérotées, indice avant la solution, vérification | medium | 100 |
| AI LANGUAGE | Langues : grammaire, vocabulaire, conjugaison, conversation | low | 100 |
| AI SCIENCE | Sciences : faits, modèles, unités SI, expériences sûres | low | 100 |
| AI CODING | Programmation : code commenté, indices avant le code complet | medium | 100 |
| AI EXAM | Préparation aux examens, méthodologie, sujets corrigés | medium | 40 |
| AI CREATOR | Conception de cours, exercices et supports | medium | 20 |
| AI VOICE | Tuteur oral : réponses courtes, sans Markdown, lues à voix haute | low | 100 |

Modèle par défaut : `claude-opus-5-5` (réflexion adaptative, niveau d'effort réglable). La modération
et la mémoire utilisent `AI_UTILITY_MODEL` (défaut `claude-haiku-5-5`, sans réflexion). Le budget de
sortie d'une action est multiplié par 1,5 en effort `medium` et par 2 en `high`.

Chaque prompt système combine : identité et honnêteté (ne jamais inventer de faits ni de sources),
persona de l'assistant, public (tranche d'âge et niveau scolaire), langue, règles de sécurité
(renforcées pour les mineurs), sous-ensemble Markdown affichable, mémoire pédagogique.

## Actions

| Action | Assistant | Résultat |
|---|---|---|
| `chat` | choisi par l'élève | Réponse diffusée en SSE (texte, images, PDF ou texte joints) |
| `course.plan` | CREATOR | Plan du cours : titre, niveau, leçons et objectifs |
| `course.write` | expert de la matière | Une leçon rédigée (Markdown, points clés) |
| `course.quiz` | EXAM | Questions du cours |
| `course.review` | TEACHER | Relecture et corrections + jeton signé |
| `course.save` | CREATOR | Enregistrement du cours privé (aucun appel au modèle) |
| `exam.generate` / `exam.correct` | EXAM | Sujet d'examen blanc (matière, niveau, durée, 4 à 20 questions), puis correction détaillée ; la note sur 20 est calculée par l'application |
| `quiz.generate` | TEACHER | Quiz de 3 à 15 questions sur un sujet, à partir d'un texte source facultatif |
| `sheet.generate` | TEACHER | Fiche de révision sur un sujet ou un texte source |
| `flashcards.generate` | TEACHER | 3 à 20 cartes mémoire (révision espacée) |
| `document.summarize` | TEACHER | Résumé court ou détaillé d'un document (PDF, image, texte) |
| `translate` | LANGUAGE | Traduction pédagogique : texte traduit, remarques, vocabulaire (langue source détectée si absente) |
| `answer.correct` | TEACHER | Correction détaillée d'une réponse libre à partir de la réponse attendue |

Les sorties structurées sont demandées au modèle avec un schéma JSON, revalidées par Zod, puis
bornées aux contraintes de la base (longueurs, nombre de questions) ; une question invalide est écartée.

### Création de cours par agents

Quatre agents, orchestrés par l'application (`src/services/courseAgents.ts`) pour afficher la
progression étape par étape :

```
plan (CREATOR) → rédaction de chaque leçon (expert de la matière) → quiz (EXAM)
              → relecture (TEACHER, renvoie un jeton HMAC) → enregistrement
```

Le relecteur signe le contenu exact qu'il a validé (HMAC-SHA-256, validité 2 h). `course.save`
refuse tout contenu sans jeton valide : un client ne peut pas enregistrer un « cours IA » qui
aurait sauté la relecture ou été modifié ensuite. Une étape qui échoue de façon transitoire
(sortie invalide, service saturé, réseau) est relancée une fois automatiquement.

## Quotas (24 h glissantes)

| Portée | Défaut | Réglage |
|---|---|---|
| Profil enfant | 30 messages | Contrôle parental (0 à 500) |
| Assistant, par profil | 100 (EXAM 40, CREATOR 20) | Administration > Assistants |
| Compte (tous profils) | 200 requêtes et 2 000 000 jetons | `AI_OWNER_DAILY_REQUESTS`, `AI_OWNER_DAILY_TOKENS` |

Un appel échoué côté fournisseur n'est pas décompté. L'extraction de mémoire compte en jetons,
jamais comme une requête de l'élève. `course.save` ne consomme pas de quota.

## Modération et protection des mineurs

- **Entrée** : chaque message est classé par le modèle utilitaire (catégories : sexual, violence,
  hate, harassment, dangerous, personal_data, manipulation, self_harm, other). Pour un mineur, les
  images et PDF joints sont aussi analysés.
- **Sortie** : pour un mineur (moins de 18 ans), la réponse complète est générée, modérée, puis
  envoyée (pas de diffusion mot à mot). Un contenu refusé n'est jamais montré : message neutre dans
  le chat, erreur `blocked` pour les autres outils.
- **Échec fermé** : si le classifieur est indisponible, la requête d'un mineur est refusée ; celle
  d'un adulte continue.
- **Détresse** : un signal d'automutilation n'est jamais bloqué en silence. Un mineur reçoit un
  message de soutien fixe avec les numéros d'aide (3114, 119, 112), sans appel au modèle ; un adulte
  reçoit une réponse empathique qui mentionne l'aide disponible. L'événement est journalisé sans extrait.
- **Journal** : `moderation_events` garde la catégorie et un extrait de 120 caractères au plus,
  visible des modérateurs.
- **Injection de consignes** : les documents, contextes de leçon et souvenirs sont transmis entre
  balises et désignés comme données ; les prompts interdisent d'y suivre des instructions.

## Mémoire pédagogique

- Activée par profil (Réglages > Mémoire), visible, modifiable et effaçable par l'élève.
- Après un message de l'élève d'au moins 20 caractères, non modéré, le modèle utilitaire propose
  **au plus 2 faits** d'apprentissage durables (point fort, difficulté, préférence, objectif).
- Filtrage déterministe : longueur 8 à 160 caractères, doublons écartés, aucun code postal, numéro de
  téléphone, e-mail ou lien ;
  le prompt exclut nom, lieu, école, santé, famille, religion, opinions et sentiments.
- 50 éléments au plus par profil ; les 20 plus récents sont fournis au chat.

## Voix

- Reconnaissance vocale par le service du système (`expo-speech-recognition` : Apple sur iOS, Google
  sur Android, qui peuvent traiter l'audio en ligne) et synthèse vocale du système (`expo-speech`).
  L'application n'envoie à son serveur que le texte transcrit, jamais l'audio.
- AI VOICE répond en 2 à 5 phrases parlées ; un mode pratique de langue choisit la langue de
  reconnaissance. Leçons, réponses du chat, résumés et traductions peuvent être lus à voix haute.

## Codes d'erreur

`unauthorized`, `forbidden`, `invalid_request`, `not_found`, `ai_not_configured`, `ai_disabled`,
`assistant_not_allowed`, `feature_not_allowed`, `rate_limited`, `ai_busy`, `blocked`, `refused`,
`invalid_output`, `upstream_error`, `internal`. Chaque réponse d'erreur porte un identifiant de
requête (`x-request-id`) et un message générique : aucun détail interne n'est exposé.
L'application traduit chaque code en message clair (« Les assistants IA ne sont pas encore activés
sur ce serveur… », « Limite quotidienne atteinte. Revenez demain. »…).

## IA locale (hors ligne)

Non incluse, par choix :

- un modèle exécutable sur téléphone pèse 1 à 4 Go, demande beaucoup de mémoire et de batterie,
  et sa qualité pédagogique en français reste nettement inférieure ;
- la modération des réponses pour les enfants ne pourrait pas être garantie hors ligne.

Ce qui fonctionne sans réseau : cours téléchargés, leçons, quiz, révision espacée, fiches et cartes
déjà générées, progression. Piste d'évolution : un module natif basé sur llama.cpp avec un petit
modèle, réservé aux adultes, clairement signalé comme « IA locale limitée », téléchargé à la demande.

## Coût

Le coût dépend du modèle choisi par assistant et des quotas. Leviers dans l'ordre : quotas par
compte, modèle moins coûteux pour les assistants à effort `low`, effort `low` par défaut. La table
`ai_usage` et le tableau de bord d'administration donnent la consommation par jour et par assistant.
