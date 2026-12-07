# Hors ligne et synchronisation

## Ce qui marche sans réseau

| Fonction | Hors ligne |
|---|---|
| 9 cours inclus dans l'application (maths, français, anglais, sciences, histoire, programmation, méthodologie, e-mail professionnel) | Oui, dès l'installation |
| Cours du serveur (officiels ou créés par l'IA) | Oui, après « Télécharger pour le hors ligne » ; mis à jour automatiquement s’ils changent |
| Leçons, quiz, résultats, XP, séries, badges, objectif quotidien | Oui |
| Révision espacée ; fiche et cartes mémoire créées à partir d'un cours (sans IA) ou déjà générées | Oui |
| Profils, mode enfant, code parent, limite de temps | Oui (les réglages parentaux se modifient en ligne) |
| Assistants IA, outils IA, création de compte, export, suppression | Non : l'écran l'indique (« Connexion internet nécessaire. ») |

Sans compte (mode local), tout est conservé sur l'appareil ; à la création d'un compte, la
progression locale est rattachée au nouveau profil puis synchronisée.

## Stockage local (SQLite)

Base `expo-sqlite` (sur le web : OPFS, ce qui impose les en-têtes `Cross-Origin-Opener-Policy` et
`Cross-Origin-Embedder-Policy` chez l'hébergeur).

| Table | Contenu | Synchronisée |
|---|---|---|
| `learners`, `parental_controls` | Profils du compte et réglages parentaux | Profils : envoi + réception ; contrôle parental : réception |
| `subjects`, `courses`, `lessons`, `questions` | Catalogue et contenus téléchargés | Réception |
| `course_progress` | Leçons terminées, meilleur score | Envoi + réception (fusion) |
| `quiz_attempts`, `xp_events`, `learner_badges` | Historique (ajout seul) | Envoi + réception |
| `flashcard_decks`, `flashcards`, `revision_sheets` | Révision | Envoi + réception |
| `learner_memory` | Mémoire pédagogique | Envoi + réception |
| `daily_usage` | Temps d'utilisation du jour (limite parentale) | Non |
| `meta` | Version du schéma, curseurs de synchronisation | Non |

## Synchronisation

- **Déclenchement** : 4 s après une écriture locale, à la connexion, au retour de l'application au
  premier plan, et toutes les 5 minutes en usage. Une seule synchronisation à la fois.
- **Envoi** (`sync_push`) : les lignes marquées « modifiées », 500 au plus par table et par passage.
  La fonction s'exécute avec les droits de l'utilisateur : les politiques RLS refusent toute ligne
  d'un profil qui n'appartient pas au compte ; une ligne refusée est signalée sans bloquer les autres.
- **Réception** (`sync_pull`) : tout ce qui a changé depuis le dernier curseur, avec une marge de
  5 minutes pour ne pas manquer une écriture concurrente.
- **Conflits** :
  - progression d'un cours : fusion (union des leçons terminées, meilleur score, première date de fin) ;
  - historique (quiz, XP, badges) : ajout seul, sans conflit possible ;
  - révision et mémoire : la modification la plus récente gagne (`updated_at`) ; les suppressions
    sont des marqueurs `deleted_at` synchronisés comme les autres changements.
- **Déconnexion** : l'application envoie d'abord les changements en attente, prévient s'il en reste,
  puis efface du téléphone les données du compte (tablettes partagées).

Réglages > Synchronisation affiche la date de la dernière synchronisation et le nombre de
changements en attente.

## Contenus officiels

`src/content/starter/` contient les 9 cours embarqués. Ils sont aussi publiés côté serveur par
`supabase/seed.sql` avec les mêmes identifiants (un test vérifie que les deux sont identiques).
Après modification d'un cours : `npm run seed:generate`.
