# État réel du projet — version 0.1.0 (5 décembre 2026)

## 1. Fonctionnalités présentes (code écrit, compilé pour ARM64, APK signés)

- **Assistant local** : moteur llama.cpp intégré, réponse affichée au fil de l'eau, bouton Arrêter,
  régénérer, copier, mode réflexion (optionnel), conversations enregistrées, recherche, renommer,
  supprimer, export JSON ou Markdown.
- **Gestionnaire de modèles** : import GGUF (stockage / carte SD / USB), téléchargement HTTPS
  facultatif (désactivé par défaut), catalogue Qwen3.5 0.8B / 2B / 4B, vérification de compatibilité,
  activation avec test réel, retour au modèle précédent, suppression confirmée, réglages (contexte,
  longueur des réponses, température, threads, réflexion par défaut).
- **Sécurité** : base chiffrée (SQLCipher), clé protégée par Android Keystore, PIN, empreinte,
  verrouillage automatique, délais progressifs après erreurs, historique des accès, effacement complet.
- **Interface** : français / anglais / espagnol, thème sombre / clair / système, 5 couleurs d'accent
  et couleurs dynamiques (Android 12+), taille du texte, animations complètes / réduites / aucune,
  navigation adaptée téléphone et tablette, logo animé (sans avatar), libellés pour TalkBack.
- **Distribution** : APK lite (18,8 Mo) et full (582 Mo, modèle inclus), signés (schémas v2 + v3),
  empreintes SHA-256, documentation.

## 2. Tests réellement exécutés

Tous exécutés sur la machine de développement (Linux x86-64), dernière exécution le 5 décembre 2026
après les dernières modifications du code.

| Test | Contenu | Résultat |
|---|---|---|
| Moteur natif C++ (vrai modèle Qwen3.5 0.8B) | découpage UTF-8, séparation de la réflexion, chargement, réponses en français et en espagnol avec emoji, suite de conversation, arrêt (par rappel et depuis un autre thread), résultat identique après un arrêt, mode réflexion, dépassement du contexte (anciens messages retirés, message trop long signalé), déchargement | 31/31 |
| Kotlin + JNI + llama.cpp (vrai modèle) | flux de réponse identique au résultat final, arrêt par fermeture d'écran, `cancel()`, rechargement | 1/1 (réponse obtenue : « Bonjour ! 👋 ») |
| Lecteur GGUF + compatibilité | métadonnées, fichiers invalides, verdicts Galaxy A05 4 Go / 6 Go, catalogue | 15/15 |
| Sécurité | AES-GCM et détection d'altération, dérivation du PIN, délais progressifs, verrouillage automatique, résistance au retour en arrière de l'horloge | 8/8 |
| Données (Robolectric, Room en mémoire) | conversations, cascade, recherche, export JSON/Markdown, emplacements de modèles, journal borné | 6/6 |
| Profil matériel | catégories A05, budget mémoire, threads, formats | 4/4 |
| Construction | compilation ARM64, lint « vital », signature vérifiée (`apksigner`), alignement 16 Ko (`zipalign -P 16`, segments ELF 0x4000), symboles retirés | OK |

## 3. Non testé (impossible dans cet environnement : pas d'émulateur ARM ni de téléphone)

- Lancement de l'application et rendu des écrans sur un appareil.
- Android Keystore / StrongBox / biométrie réels.
- Base **chiffrée** SQLCipher sur Android (les tests utilisent une base non chiffrée en mémoire).
- Choix de la variante processeur de llama.cpp sur ARM et vitesse réelle sur Helio G85.
- Copie du modèle inclus depuis l'APK full, téléchargement depuis l'application.
- Changement de langue, TalkBack, disposition tablette.

Le premier test sur un Galaxy A05 est donc l'étape prioritaire (voir `PLAN.md`, version 0.2).

## 4. Limites connues

- Verrouillage : tant que l'application reste en mémoire, la base reste ouverte (l'écran de
  verrouillage masque l'interface). Au redémarrage de l'application, le PIN est indispensable.
- Processeurs 64 bits ARM uniquement (`arm64-v8a`) ; calcul sur CPU (pas de GPU).
- Optimisation R8 désactivée tant que l'application n'a pas été testée sur appareil (APK plus gros).
- Le modèle 0.8B fait des erreurs factuelles et de calcul ; le mode réflexion est lent sur A05.
- Version full : le modèle occupe deux fois l'espace (dans l'APK et dans l'espace privé).

## 5. Non réalisé à ce jour

Voix (STT/TTS), mémoire à long terme contrôlable, multi-agents, projets et tâches, notifications,
documents / OCR, studios créatifs, studio de développement, automatisation Android, espace de
sécurité défensive, profils séparés, synchronisation entre appareils, sauvegardes chiffrées,
mode Internet pour la recherche web. Rien de tout cela n'apparaît dans l'interface sous forme de
bouton : seule une mention « Prévu (non disponible dans cette version) » figure dans **À propos**.
