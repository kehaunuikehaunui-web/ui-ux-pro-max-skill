import { buildCourse } from './helpers.ts';

const FENCE = '```';

export default buildCourse(
  6,
  {
    subjectId: 'programmation',
    title: 'Premiers pas en Python',
    summary: 'Variables, conditions et boucles : les trois briques pour écrire tes premiers programmes en Python.',
    level: 'lycee',
    ageMin: 13,
    ageMax: 99,
    tags: ['python', 'algorithmique', 'débutant', 'SNT'],
  },
  [
    {
      title: 'Variables et types',
      durationMinutes: 7,
      keyPoints: [
        'Une variable associe un nom à une valeur : age = 15.',
        'Types de base : int, float, str, bool.',
        'print() affiche, type() indique le type d’une valeur.',
      ],
      content: `## Une variable, c’est une étiquette

En Python, on crée une variable en lui **affectant** une valeur avec le signe **=** :

${FENCE}python
prenom = "Inès"
age = 15
taille = 1.62
majeur = False
${FENCE}

## Les types de base

| Type | Signification | Exemple |
|---|---|---|
| int | nombre entier | 15 |
| float | nombre à virgule (avec un point !) | 1.62 |
| str | texte (chaîne de caractères) | "Inès" |
| bool | vrai ou faux | True, False |

## Afficher et calculer

${FENCE}python
print(age + 1)          # affiche 16
print(2 ** 3)           # puissance : affiche 8
print(type(taille))     # affiche <class 'float'>
print(f"{prenom} a {age} ans")
${FENCE}

> « "42" » (entre guillemets) est un **texte**, alors que 42 est un **nombre** : "42" + 1 provoque une erreur.`,
    },
    {
      title: 'Les conditions',
      durationMinutes: 7,
      keyPoints: [
        'if / elif / else permettent de choisir quoi exécuter.',
        'Comparaisons : ==, !=, <, <=, >, >=.',
        'L’indentation (4 espaces) délimite les blocs : elle fait partie de la syntaxe.',
      ],
      content: `## Choisir selon une condition

${FENCE}python
note = 14

if note >= 16:
    print("Très bien")
elif note >= 10:
    print("Validé")
else:
    print("À retravailler")
${FENCE}

Ce programme affiche **Validé**.

## Les comparaisons

| Opérateur | Sens |
|---|---|
| == | égal à |
| != | différent de |
| < et <= | inférieur, inférieur ou égal |
| > et >= | supérieur, supérieur ou égal |

> Ne confonds pas **=** (affectation : on range une valeur) et **==** (comparaison : on teste une égalité).

## L’indentation est obligatoire

Les instructions d’un bloc sont **décalées** (en général de 4 espaces). Sans indentation correcte, Python affiche une erreur *IndentationError*.`,
    },
    {
      title: 'Les boucles',
      durationMinutes: 8,
      keyPoints: [
        'for i in range(n) répète n fois, avec i allant de 0 à n − 1.',
        'range(a, b) va de a inclus à b exclu.',
        'while répète tant qu’une condition est vraie.',
      ],
      content: `## La boucle for

${FENCE}python
for i in range(5):
    print(i)
${FENCE}

Ce code affiche 0, 1, 2, 3, 4 : la boucle s’exécute **5 fois** et **range(5)** s’arrête **avant** 5.

**range(2, 6)** donne 2, 3, 4, 5 (le début est inclus, la fin exclue).

## Accumuler un résultat

${FENCE}python
total = 0
for n in range(1, 4):
    total = total + n
print(total)   # 1 + 2 + 3 = 6
${FENCE}

## La boucle while

${FENCE}python
compte = 3
while compte > 0:
    print(compte)
    compte = compte - 1
print("Décollage !")
${FENCE}

> Attention aux **boucles infinies** : la condition du while doit finir par devenir fausse.`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Quel est le type de la valeur 3.5 en Python ?',
      choices: ['int', 'float', 'str', 'bool'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Un nombre à virgule (écrit avec un point) est de type float.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'short_text',
      prompt: 'Qu’affiche l’instruction print(2 ** 3) ?',
      choices: [],
      answer: { kind: 'short_text', accepted: ['8'] },
      explanation: '** est l’opérateur puissance : 2³ = 8.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'multiple_choice',
      prompt: 'Parmi ces valeurs, lesquelles sont de type str ?',
      choices: ['"42"', '42', '\'bonjour\'', 'True'],
      answer: { kind: 'multiple_choice', indices: [0, 2] },
      explanation: 'Tout ce qui est entre guillemets (simples ou doubles) est une chaîne. 42 est un int et True un bool.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Quel opérateur teste l’égalité entre deux valeurs ?',
      choices: ['=', '==', '===', ':='],
      answer: { kind: 'single_choice', index: 1 },
      explanation: '== compare ; = affecte une valeur à une variable.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'true_false',
      prompt: 'En Python, l’indentation fait partie de la syntaxe.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'Les blocs (if, for, while, def…) sont délimités par l’indentation.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'numeric',
      prompt: 'Combien de fois s’exécute le corps de la boucle « for i in range(5): » ?',
      choices: [],
      answer: { kind: 'numeric', value: 5 },
      explanation: 'range(5) produit 0, 1, 2, 3, 4 : cinq valeurs.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'single_choice',
      prompt: 'Quelles valeurs produit range(2, 6) ?',
      choices: ['2, 3, 4, 5', '2, 3, 4, 5, 6', '3, 4, 5, 6', '2 et 6'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'Le début est inclus, la fin exclue.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'numeric',
      prompt: 'Que vaut total après ce code ? total = 0 puis, pour n dans range(1, 4) : total = total + n',
      choices: [],
      answer: { kind: 'numeric', value: 6 },
      explanation: 'n prend les valeurs 1, 2 et 3 : 0 + 1 + 2 + 3 = 6.',
      difficulty: 2,
    },
  ],
);
