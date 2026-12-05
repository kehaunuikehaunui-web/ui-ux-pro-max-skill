# KHN AI OFFLINE

Assistant personnel Android qui fonctionne **sur le téléphone, sans serveur** : modèle d'IA open
source exécuté localement (llama.cpp), historique chiffré, interface en français, anglais et espagnol.

Version **0.1.0** — appareil de référence : Samsung Galaxy A05.

| Document | Contenu |
|---|---|
| [docs/INSTALLATION.md](docs/INSTALLATION.md) | installer l'APK, premier lancement, modèles, compilation |
| [docs/ETAT.md](docs/ETAT.md) | ce qui fonctionne, ce qui a été testé, ce qui ne l'a pas été |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | modules, moteur d'IA, sécurité et confidentialité |
| [docs/APPAREILS.md](docs/APPAREILS.md) | compatibilité, catégories d'appareils, modèle de plus de 3 Go |
| [docs/PLAN.md](docs/PLAN.md) | phases, versions prévues, reprise du développement |

## En bref

- Un seul modèle principal actif (format GGUF), remplaçable, vérifié avant activation, avec retour
  au modèle précédent. Par défaut : Qwen3.5 0.8B (Apache-2.0, 537 Mo).
- Aucune donnée envoyée : l'accès Internet est désactivé par défaut et ne sert qu'à télécharger un
  modèle choisi par l'utilisateur.
- Base de données chiffrée (SQLCipher), PIN, empreinte, verrouillage automatique, historique des accès.
- Deux APK : **lite** (18,8 Mo, sans modèle) et **full** (582 Mo, modèle inclus).

## Licences des composants

llama.cpp / ggml (MIT), SQLCipher Community Edition (BSD), AndroidX et Jetpack Compose (Apache-2.0),
Kotlin (Apache-2.0), modèles Qwen3.5 (Apache-2.0).
