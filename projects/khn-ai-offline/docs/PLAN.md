# Plan de développement

## 1. Phases de la méthode

| Phase | Contenu | État |
|---|---|---|
| 1. Analyse | exigences, appareil de référence (Galaxy A05), choix du moteur et du modèle, faisabilité d'un modèle > 3 Go dans l'APK | terminée (`APPAREILS.md`, `ARCHITECTURE.md`) |
| 2. Fondations | projet modulaire, thème, navigation adaptative, 3 langues, base chiffrée, PIN, biométrie, verrouillage, historique des accès | terminée — non testée sur appareil |
| 3. IA | moteur llama.cpp, gestionnaire de modèles (compatibilité, activation testée, retour arrière), conversation en continu | terminée — testée sur ordinateur, pas sur téléphone |
| 4. Fonctionnalités | modules listés en section 2 | à faire |
| 5. Qualité | tests sur appareil réel, TalkBack, tablettes, optimisation R8, tests automatisés sur appareil | partielle (tests unitaires et natifs uniquement) |
| 6. Livraison | APK signés, empreintes, documentation | version 0.1.0 livrée |

## 2. Versions prévues

Chaque module n'apparaît dans l'interface que lorsque son moteur est réellement intégré et testé.

| Version | Contenu | Moteurs locaux envisagés (open source) | Galaxy A05 |
|---|---|---|---|
| 0.2 Validation | essai sur A05 et corrections, vitesses réelles, R8, sauvegarde chiffrée (export/import), mémoire contrôlable (faits validés par l'utilisateur, modifiables, supprimables) | — | oui |
| 0.3 Voix | dictée, lecture des réponses, mode mains libres | whisper.cpp (modèle tiny/base) ou sherpa-onnx ; synthèse Android hors ligne ou Piper | oui (modèles légers) |
| 0.4 Documents | import PDF / texte / image, OCR, questions sur un document, recherche sémantique dans l'historique | Tesseract (fra/eng/spa), petit modèle d'embeddings GGUF via llama.cpp | oui |
| 0.5 Agents et projets | agents spécialisés (planification, rédaction, vérification) exécutés à tour de rôle sur le LLM unique, outils locaux, projets, tâches, rappels, notifications personnalisables | orchestrateur Kotlin, WorkManager | oui (séquentiel) |
| 0.6 Studios | écriture, développement (éditeur, explication de code), image si l'appareil le permet | stable-diffusion.cpp pour l'image | image : non (trop lent) |
| 0.7 Android et sécurité défensive | actions Android avec confirmation (alarme, agenda, partage), audit des autorisations et réglages de sécurité (pas un antivirus) | API Android | oui |
| 0.8 Profils et synchronisation | profils séparés (base et clé distinctes), synchronisation chiffrée entre appareils sur le réseau local, sans cloud | — | oui |
| 1.0 | audit de sécurité, tests automatisés sur appareil, accessibilité complète | — | — |

## 3. Reprendre le développement

1. Ce dépôt, branche `ccr-1a1b985a-en2iup`, dossier `projects/khn-ai-offline`.
2. Préparer l'environnement : `INSTALLATION.md`, section 5.
3. Signer les mises à jour avec **la même clé** que la version 0.1.0 (sinon Android refuse la mise à
   jour sans désinstallation).
4. Commencer par la version 0.2 : installer l'APK sur le Galaxy A05, noter ce qui se passe à chaque
   étape (écran, message d'erreur, vitesse de réponse), corriger, puis poursuivre le tableau.
