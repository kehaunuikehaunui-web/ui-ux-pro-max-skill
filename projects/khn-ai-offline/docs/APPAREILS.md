# Compatibilité des appareils

## Appareil de référence : Samsung Galaxy A05 (SM-A055F)

| Élément | Valeur |
|---|---|
| Processeur | MediaTek Helio G85 — 2 × Cortex-A75 (2,0 GHz) + 6 × Cortex-A55 (1,8 GHz), ARMv8.2 (dotprod, fp16) |
| GPU | Mali-G52 MC2 (non utilisé : moteur CPU) |
| RAM | 4 Go ou 6 Go selon la version |
| Stockage | 64 ou 128 Go (+ microSD) |
| Android | 13 au lancement ; mises à jour ultérieures selon les régions (non vérifiées ici) |

## Catégories utilisées par l'application

| Catégorie | RAM totale (mesurée par Android) | Modèle recommandé | Réglages par défaut |
|---|---|---|---|
| Modeste | < 5 Go (ex. A05 4 Go) | Qwen3.5 0.8B Q4_0 (537 Mo) | contexte 2048, réponses ≤ 384 jetons |
| Intermédiaire | 5 à 7 Go (ex. A05 6 Go) | Qwen3.5 2B Q4_0 (1,13 Go) | contexte 4096, réponses ≤ 512 |
| Puissant | ≥ 7 Go | Qwen3.5 4B Q4_0 (2,41 Go) | contexte 8192, réponses ≤ 1024 |

Budget mémoire accordé au modèle : `min(RAM totale − 2,2 Go, 60 % de la RAM)`. Sur un A05 de 4 Go
(≈ 3,7 Go visibles), cela donne ≈ 1,5 Go : le 0.8B est « compatible », le 2B « avec réserves »,
le 4B est refusé. Aucun modèle trop lourd n'est activé de force.

Il n'y a pas de tableau de bord de performances pour l'utilisateur ; les vérifications de
compatibilité sont faites à chaque installation/activation.

## Performances

Mesurées sur la machine de développement (processeur x86-64 Xeon 2,1 GHz, 4 threads, même code
moteur que l'application) — **pas sur un téléphone** :

| Modèle | Génération (8 mesures) |
|---|---|
| Qwen3.5 0.8B Q4_0 | 31 à 45 jetons/s |
| Qwen3.5 2B Q4_0 | 16 à 18 jetons/s |

**Estimations (non mesurées)** pour le Galaxy A05 : 0.8B ≈ 5–10 jetons/s, 2B ≈ 2–4 jetons/s,
chargement du modèle de quelques secondes. Ces chiffres doivent être confirmés sur l'appareil.

Qualité : le 0.8B répond correctement aux échanges simples en français, anglais et espagnol, mais
peut se tromper sur les faits et le calcul ; le 2B est nettement meilleur. Les réponses ne doivent
pas être considérées comme fiables sans vérification.

## Un modèle de plus de 3 Go dans l'APK ?

Vérification faite :

1. **Limite du format** : un APK est une archive ZIP. Sans extension ZIP64 (non prise en charge par
   la signature APK), un fichier et l'archive sont limités à 4 Gio. Un modèle de 3 Go + l'application
   resterait sous la limite, mais très près.
2. **Installation** : Android copie l'APK puis extrait les bibliothèques ; il faut prévoir environ
   2 × la taille de l'APK d'espace libre pendant l'installation, puis la copie du modèle vers l'espace
   privé (×3 au total pendant le premier lancement si le modèle est copié).
3. **Mémoire** : un modèle de 3 Go nécessite environ 3,5 Go de RAM pour fonctionner.
   - Galaxy A05 4 Go (budget ≈ 1,5 Go) : **refusé** par la vérification de compatibilité.
   - Galaxy A05 6 Go (budget ≈ 3,4 Go) : signalé « avec réserves » — marge quasi nulle, risque de
     fermeture par Android, vitesse estimée à 1–2 jetons/s. Déconseillé.
   Le mode de distribution (APK ou fichier séparé) ne change rien à cette limite.
4. **Distribution** : un fichier de plus de 3 Go est difficile à transférer et à mettre à jour (un
   changement de code obligerait à retélécharger tout le modèle).

**Décision retenue** :

- APK **lite** (sans modèle) + import d'un fichier GGUF depuis le stockage, une carte SD ou une clé USB
  (aucun cloud obligatoire) ; téléchargement HTTPS optionnel, désactivé par défaut.
- APK **full** contenant le modèle par défaut (0.8B, ≈ 537 Mo), installé et vérifié au premier lancement.
- Les gros modèles (≥ 3 Go) restent installables par fichier séparé sur les appareils puissants, après
  vérification de compatibilité.
