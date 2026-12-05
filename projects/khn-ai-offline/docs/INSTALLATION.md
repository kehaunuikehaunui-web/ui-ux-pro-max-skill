# Installation et compilation

## 1. Quel fichier choisir ?

| Fichier | Taille | Contenu | Espace libre conseillé |
|---|---|---|---|
| `KHN-AI-Offline-0.1.0-lite.apk` | 18,8 Mo | application sans modèle | ≈ 1 Go (application ≈ 40 Mo + modèle 537 Mo + marge) |
| `KHN-AI-Offline-0.1.0-full.apk` | 582 Mo | application + Qwen3.5 0.8B | ≈ 2 Go pendant l'installation, ≈ 1,2 Go ensuite |

La version **full** occupe plus de place : Android garde l'APK (modèle inclus) et l'application
copie le modèle dans son espace privé au premier lancement (llama.cpp a besoin d'un fichier normal).

Conseil pour un Galaxy A05 : **lite**, puis téléchargement du modèle dans l'application (une seule
fois, en Wi-Fi). Prenez **full** si vous préférez tout transférer en un seul fichier.

Contrôle d'intégrité (`dist/SHA256SUMS.txt`) :

```
2edcd7558a9d49c3fffadc34a9f1b7ca97c51f685d4e3fe52d807f3eba16ddb7  KHN-AI-Offline-0.1.0-lite.apk
83d98f657d9ab755d4733b3eb3beaec8f7332fe51e35bbce31b78ffc4ba8c825  KHN-AI-Offline-0.1.0-full.apk
```

Certificat de signature (SHA-256) :
`4F:97:E7:F5:BE:70:4F:53:92:41:F1:CD:31:51:06:F0:CA:C1:8E:D1:51:6E:26:CB:BF:9C:C5:52:AA:F9:06:45`
(vérification : `apksigner verify --print-certs fichier.apk`).

## 2. Installer sur le téléphone

1. Copiez l'APK sur le téléphone (téléchargement, câble USB ou carte mémoire).
2. Ouvrez **Mes fichiers** → **Téléchargements** (ou le dossier utilisé) et touchez le fichier.
3. Si Android refuse : touchez **Paramètres**, activez **Autoriser depuis cette source**, revenez.
4. Touchez **Installer**. Play Protect peut signaler une application inconnue : c'est normal pour une
   application installée hors Play Store (**Plus de détails** → **Installer quand même**).
5. Ouvrez **KHN AI**.

Vérification des développeurs Android : Google l'applique depuis le 30 septembre 2026 au Brésil, en
Indonésie, à Singapour et en Thaïlande, et prévoit une extension mondiale en 2027. Là où elle
s'applique, une application d'un développeur non enregistré ne s'installe que par le parcours avancé
(paramètres développeur, attente unique de 24 h) ou par ADB depuis un ordinateur. Pour éviter cela,
la clé de signature devra être enregistrée auprès de Google avant l'extension.

Mises à jour : une nouvelle version signée avec **la même clé** s'installe par-dessus l'ancienne et
conserve les données. Avec une autre clé, Android impose de désinstaller (les données sont perdues :
exportez vos conversations avant). La désinstallation efface tout (aucune sauvegarde Android).

## 3. Premier lancement

1. **Langue** : Système, Français, English, Español (modifiable ensuite dans Réglages).
2. **Vos données restent ici** : création du coffre de clés chiffré.
3. **Protéger l'application** : code PIN de 4 à 12 chiffres (recommandé) ou « Plus tard ».
   Un PIN oublié rend l'historique irrécupérable.
4. **Modèle d'IA** :
   - version full : **Installer le modèle inclus** (copie, vérification SHA-256, chargement et test) ;
   - version lite : **Choisir un modèle** ouvre l'écran Modèles.

## 4. Ajouter ou changer de modèle (écran **Modèles**)

- **Télécharger (Internet)** : activez d'abord **Réglages → Accès Internet**, puis touchez
  **Télécharger** sur un modèle du catalogue (recommandé pour cet appareil / trop lourd). Le fichier
  vient de huggingface.co et son SHA-256 est vérifié. Rien d'autre n'est envoyé.
- **Importer un fichier GGUF** : depuis le stockage, une carte mémoire ou une clé USB (sans Internet).
  Fichier conseillé pour un A05 : `Qwen3.5-0.8B-Q4_0.gguf` (dépôt `ggml-org/Qwen3.5-0.8B-GGUF`).
- Après copie, la **vérification de compatibilité** s'affiche ; **Activer** charge et teste le modèle.
  En cas d'échec, le modèle précédent est rétabli automatiquement.
- **Revenir au modèle précédent** : réactive la copie de secours.

## 5. Compiler depuis les sources

Prérequis : JDK 17 ou plus récent, Android SDK (plateforme 36, build-tools 36.0.0),
NDK 28.2.13676358, CMake 3.31.6, Git, environ 10 Go libres.

```bash
cd projects/khn-ai-offline
echo "sdk.dir=/chemin/vers/android-sdk" > local.properties
scripts/fetch-llama-cpp.sh                  # llama.cpp b13019, commit vérifié
scripts/fetch-default-model.sh              # uniquement pour la version full (SHA-256 vérifié)
```

Signature (fichier `keystore.properties`, jamais versionné) :

```properties
storeFile=/chemin/khn-release.jks
storePassword=...
keyAlias=khn-release
keyPassword=...
```

(ou variables d'environnement `KHN_KEYSTORE_FILE`, `KHN_KEYSTORE_PASSWORD`, `KHN_KEY_ALIAS`,
`KHN_KEY_PASSWORD`). Sans signature configurée, les APK release sont produits non signés.

```bash
./gradlew :app:assembleLiteRelease :app:assembleFullRelease   # APK dans app/build/outputs/apk/
./gradlew :app:assembleLiteDebug                               # version de développement
```

Tests :

```bash
./gradlew :core:common:test :ai:engine:test :core:security:testDebugUnitTest \
          :core:data:testDebugUnitTest

# Moteur natif sur l'ordinateur (vrai modèle) :
cmake -S ai/llama/src/main/cpp/host -B build/host -G Ninja -DCMAKE_BUILD_TYPE=Release
ninja -C build/host
build/host/khn_engine_host_test /chemin/Qwen3.5-0.8B-Q4_0.gguf

# Kotlin + JNI + llama.cpp (vrai modèle) :
KHN_HOST_JNI_DIR=$PWD/build/host KHN_TEST_MODEL=/chemin/Qwen3.5-0.8B-Q4_0.gguf \
  ./gradlew :ai:llama:testDebugUnitTest
```

Note réseau : si Maven Central répond « 429 Too Many Requests », le miroir Google déclaré dans
`settings.gradle.kts` prend le relais.
