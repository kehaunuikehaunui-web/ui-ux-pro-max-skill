# KHN AI OFFLINE — Architecture

## 1. Vue d'ensemble

Application Android native (Kotlin, Jetpack Compose, Material 3) avec un moteur d'IA local
(llama.cpp, C++) appelé par JNI. Aucune fonction annoncée « hors ligne » ne dépend d'un serveur.

```
app/                  Interface (Compose), navigation adaptative, écrans, ViewModels
core/designsystem/    Thème (clair/sombre, 5 accents, couleurs dynamiques), logo vectoriel, composants
core/security/        Coffre de clés (Android Keystore), PIN, biométrie, verrouillage, journal d'accès
core/data/            Base chiffrée Room + SQLCipher, réglages (DataStore), gestionnaire de modèles
core/common/          Profil matériel (RAM, cœurs, stockage), catégories d'appareils, formats
ai/engine/            Interfaces du moteur (LlmEngine), lecteur GGUF, vérificateur de compatibilité, catalogue
ai/llama/             Implémentation llama.cpp : C++ (khn_engine.cpp), pont JNI (khn_jni.cpp), Kotlin (LlamaEngine)
third_party/llama.cpp Sources llama.cpp épinglées (tag b13019, commit 7f6ead10), récupérées par script
```

Dépendances : `app → data → (security, engine, common)`, `app → llama → engine`. Le module
`ai/engine` est du Kotlin pur (testable sur JVM) ; il ne connaît pas llama.cpp.

## 2. Moteur d'IA local

- **Un seul LLM principal actif** à la fois, plus au maximum **une copie de secours** (retour arrière).
- Format : GGUF (llama.cpp). 185 architectures reconnues (liste générée depuis llama.cpp b13019) ;
  les modèles non conversationnels (embeddings, voix…) sont refusés.
- Exécution CPU (ARM64) : llama.cpp est compilé avec 7 variantes processeur (ARMv8.0 → ARMv9.2) ;
  la bonne est choisie au démarrage selon le processeur (le Helio G85 utilise la variante ARMv8.2
  dotprod/fp16).
- Chaque conversation est mise en forme avec le modèle de conversation (template Jinja) contenu dans
  le fichier GGUF ; en cas d'échec, repli sur le format intégré à llama.cpp.
- Le texte saisi par l'utilisateur est tokenisé **sans** interprétation des jetons spéciaux (empêche
  l'injection de balises de contrôle).
- Si la conversation dépasse le contexte, les messages les plus anciens sont retirés (le message
  système et le dernier message sont conservés) et l'interface l'indique.
- Arrêt immédiat possible (bouton Arrêter, fermeture de l'écran) : un drapeau atomique interrompt la
  boucle native, y compris pendant la lecture du prompt.
- Mode « réflexion » (raisonnement) optionnel, désactivé par défaut (plus lent).

### Installation / activation d'un modèle (gestionnaire de modèles)

1. Copie du fichier (stockage, carte SD, USB via le sélecteur Android, fichier inclus dans l'APK
   « full », ou téléchargement HTTPS si l'utilisateur a activé Internet) dans l'espace privé,
   avec calcul SHA-256 pendant la copie.
2. Lecture des métadonnées GGUF (architecture, quantification, taille, couches, modèle de conversation).
3. **Vérification de compatibilité** : architecture prise en charge, mémoire estimée (poids + cache KV
   + marge) comparée au budget de l'appareil, stockage libre, lenteur prévisible.
   Verdict : compatible / utilisable avec réserves / incompatible (activation bloquée).
4. Activation = chargement réel + génération d'un jeton de test. En cas d'échec, le modèle précédent
   est rechargé automatiquement et la nouvelle copie supprimée (le fichier d'origine n'est pas touché).
5. Le modèle précédent devient la copie de secours ; l'ancienne copie de secours est supprimée après
   confirmation explicite de l'utilisateur (dialogue de vérification).

## 3. Données et confidentialité

| Donnée | Stockage | Protection |
|---|---|---|
| Conversations, messages, journal d'accès, liste des modèles | `khn.db` (Room + SQLCipher) | AES-256, clé aléatoire de 256 bits (DEK) |
| DEK | `noBackupFilesDir/security/vault.json` | chiffrée par une clé Android Keystore (matérielle si disponible, StrongBox si présent) ; avec PIN : chiffrée en plus par PBKDF2-HMAC-SHA256 (150 000 itérations) du PIN |
| Copie biométrique de la DEK | idem | clé Keystore exigeant une authentification biométrique forte à chaque usage, invalidée si une nouvelle empreinte est enregistrée |
| Réglages d'apparence, mode Internet, paramètres du modèle | DataStore (privé à l'app) | non sensibles, aucun contenu de conversation |
| Fichiers de modèles | `filesDir/models` | poids publics (non chiffrés) |

- Sauvegardes Android et transfert entre appareils désactivés (`allowBackup=false`, règles d'extraction).
- Sans PIN : la base est illisible hors de ce téléphone (clé dans le Keystore), mais l'application
  s'ouvre sans code.
- Avec PIN : sans le PIN (ou l'empreinte), la clé de la base ne peut pas être reconstituée. **Un PIN
  oublié = données irrécupérables** (aucune porte dérobée).
- Essais de PIN : 5 essais libres, puis délai de 30 s doublé à chaque échec (maximum 1 h), conservé
  après redémarrage de l'application.
- Verrouillage automatique (immédiat, 30 s, 1, 5, 15 min, jamais) quand l'application passe en arrière-plan.
  Limite : pendant que le processus vit, la base reste ouverte en mémoire (le verrouillage masque
  l'interface) ; au redémarrage de l'application, le PIN est indispensable pour déchiffrer.
- Journal d'accès local (chiffré) : déverrouillages, échecs, exports, suppressions, changements de modèle.
- Export : JSON (format `khn-ai-offline/conversations`, version 1) ou Markdown, uniquement vers
  l'emplacement choisi par l'utilisateur (sélecteur Android).
- Suppression : une conversation, toutes les conversations, ou effacement complet (base, clés,
  modèles, réglages) — toujours après confirmation.
- Réseau : permission INTERNET déclarée uniquement pour le téléchargement de modèles, utilisée
  seulement si l'utilisateur active « Accès Internet » puis confirme chaque téléchargement. Aucune
  statistique, aucun compte, aucune publicité.

## 4. Interface

- Navigation adaptative : barre inférieure (téléphone), rail latéral (tablette / paysage).
- Écrans : Accueil, Conversations (recherche, renommer, supprimer, exporter), Conversation (réponse en
  continu, arrêt, copie, régénération, affichage de la réflexion), Modèles, Réglages, Historique des
  accès, écran de verrouillage, accueil de premier lancement.
- Langues : français, anglais, espagnol (choix dans l’application, Android 8 et versions suivantes).
- Accessibilité : taille du texte 85–160 %, animations complètes / réduites / désactivées, libellés
  pour lecteur d'écran (TalkBack), contrastes clair et sombre.
- Identité : logo vectoriel abstrait (hexagone + trois nœuds), **aucun avatar ni personnage**.

## 5. Choix techniques et raisons

| Choix | Raison |
|---|---|
| llama.cpp (MIT) | moteur hors ligne le plus mature sur ARM, format GGUF standard, pas de dépendance réseau |
| Qwen3.5 0.8B Q4_0 par défaut | ~537 Mo, tient dans le budget mémoire d'un appareil de 4 Go, multilingue (FR/EN/ES), licence Apache-2.0 ; Q4_0 bénéficie du réarrangement ARM de llama.cpp |
| SQLCipher | chiffrement complet de la base, standard reconnu |
| Injection de dépendances manuelle | aucun générateur de code supplémentaire, démarrage rapide |
| R8 désactivé | évite des plantages liés à JNI/réflexion tant que l'application n'a pas été testée sur appareil |
| Bibliothèques natives extraites à l'installation | llama.cpp choisit sa variante processeur en parcourant le dossier des bibliothèques |
