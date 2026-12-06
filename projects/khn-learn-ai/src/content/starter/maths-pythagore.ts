import { buildCourse } from './helpers.ts';

export default buildCourse(
  2,
  {
    subjectId: 'maths',
    title: 'Le théorème de Pythagore',
    summary: 'Calculer une longueur dans un triangle rectangle et démontrer qu’un triangle est (ou n’est pas) rectangle.',
    level: 'college',
    ageMin: 13,
    ageMax: 16,
    tags: ['géométrie', 'triangle rectangle', '4e', '3e'],
  },
  [
    {
      title: 'L’énoncé du théorème',
      durationMinutes: 6,
      keyPoints: [
        'L’hypoténuse est le côté opposé à l’angle droit ; c’est le plus long côté.',
        'Si ABC est rectangle en A, alors BC² = AB² + AC².',
      ],
      content: `## Le triangle rectangle

Un triangle **rectangle** possède un angle droit. Le côté **opposé à l’angle droit** s’appelle l’**hypoténuse** : c’est toujours le **plus long** des trois côtés.

## Le théorème

> Si un triangle ABC est rectangle en A, alors **BC² = AB² + AC²**.

Autrement dit : le carré de l’hypoténuse est égal à la somme des carrés des deux autres côtés.

Rappel : BC² signifie BC × BC. Par exemple 5² = 25.

## Vérifions sur un exemple

Dans un triangle rectangle dont les côtés de l’angle droit mesurent 3 cm et 4 cm :

- 3² + 4² = 9 + 16 = 25
- 25 = 5², donc l’hypoténuse mesure **5 cm**.

Le triplet (3 ; 4 ; 5) est le plus célèbre des « triplets pythagoriciens ».`,
    },
    {
      title: 'Calculer une longueur',
      durationMinutes: 8,
      keyPoints: [
        'Hypoténuse : on additionne les carrés puis on prend la racine carrée.',
        'Côté de l’angle droit : on soustrait les carrés puis on prend la racine carrée.',
      ],
      content: `## Calculer l’hypoténuse

Triangle EFG rectangle en F, avec EF = 6 cm et FG = 8 cm.

D’après le théorème de Pythagore : EG² = EF² + FG² = 36 + 64 = 100.

Donc EG = √100 = **10 cm**.

## Calculer un côté de l’angle droit

Triangle ABC rectangle en A, avec BC = 13 cm (hypoténuse) et AC = 5 cm.

BC² = AB² + AC², donc AB² = BC² − AC² = 169 − 25 = 144.

Donc AB = √144 = **12 cm**.

## Quand le résultat n’est pas entier

Diagonale d’un rectangle de 4 cm sur 7 cm : d² = 16 + 49 = 65, donc d = √65 ≈ **8,1 cm** (arrondi au dixième, avec la calculatrice).

> Méthode à rédiger : 1) je nomme le triangle rectangle et son angle droit ; 2) j’écris l’égalité de Pythagore ; 3) je remplace et je calcule ; 4) je conclus avec l’unité.`,
    },
    {
      title: 'La réciproque et la contraposée',
      durationMinutes: 7,
      keyPoints: [
        'Réciproque : si BC² = AB² + AC², alors le triangle est rectangle en A.',
        'Contraposée : si l’égalité est fausse, le triangle n’est pas rectangle.',
        'On teste toujours avec le plus grand côté.',
      ],
      content: `## Prouver qu’un triangle est rectangle : la réciproque

> Si, dans un triangle ABC, **BC² = AB² + AC²**, alors ce triangle est **rectangle en A**.

Exemple : un triangle a pour côtés 6 cm, 8 cm et 10 cm. Le plus grand côté mesure 10 cm.

- 10² = 100
- 6² + 8² = 36 + 64 = 100

L’égalité est vraie : le triangle est **rectangle**.

## Prouver qu’un triangle n’est pas rectangle : la contraposée

> Si **BC² ≠ AB² + AC²** (avec BC le plus grand côté), alors le triangle **n’est pas** rectangle.

Exemple : côtés 5 cm, 6 cm et 8 cm.

- 8² = 64
- 5² + 6² = 25 + 36 = 61

61 ≠ 64 : le triangle **n’est pas rectangle**.

## À retenir

| Je veux… | J’utilise… |
|---|---|
| calculer une longueur | le théorème |
| montrer qu’un triangle est rectangle | la réciproque |
| montrer qu’un triangle n’est pas rectangle | la contraposée |`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Dans un triangle ABC rectangle en A, quel côté est l’hypoténuse ?',
      choices: ['[AB]', '[AC]', '[BC]', 'Aucun des trois'],
      answer: { kind: 'single_choice', index: 2 },
      explanation: 'L’hypoténuse est le côté opposé à l’angle droit. L’angle droit est en A, donc l’hypoténuse est [BC].',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'true_false',
      prompt: 'L’hypoténuse est toujours le plus long côté d’un triangle rectangle.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'Son carré est la somme des carrés des deux autres côtés : elle est donc plus longue que chacun d’eux.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Quelle égalité traduit le théorème de Pythagore pour un triangle EFG rectangle en F ?',
      choices: ['EG² = EF² + FG²', 'EF² = EG² + FG²', 'FG² = EF² + EG²', 'EG = EF + FG'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'L’angle droit est en F : l’hypoténuse est [EG], donc EG² = EF² + FG².',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'numeric',
      prompt: 'Les côtés de l’angle droit d’un triangle rectangle mesurent 6 cm et 8 cm. Combien mesure l’hypoténuse (en cm) ?',
      choices: [],
      answer: { kind: 'numeric', value: 10 },
      explanation: '6² + 8² = 36 + 64 = 100, et √100 = 10.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'numeric',
      prompt: 'L’hypoténuse mesure 13 cm et un côté de l’angle droit mesure 5 cm. Combien mesure l’autre côté (en cm) ?',
      choices: [],
      answer: { kind: 'numeric', value: 12 },
      explanation: '13² − 5² = 169 − 25 = 144, et √144 = 12.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'numeric',
      prompt: 'Quelle est la longueur de la diagonale d’un rectangle de 4 cm sur 7 cm ? Arrondis au dixième (en cm).',
      choices: [],
      answer: { kind: 'numeric', value: 8.1, tolerance: 0.05 },
      explanation: 'd² = 4² + 7² = 16 + 49 = 65, donc d = √65 ≈ 8,06, soit 8,1 cm au dixième.',
      difficulty: 3,
    },
    {
      lesson: 3,
      type: 'true_false',
      prompt: 'Un triangle dont les côtés mesurent 5 cm, 6 cm et 8 cm est rectangle.',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: '8² = 64 alors que 5² + 6² = 61. Comme 61 ≠ 64, le triangle n’est pas rectangle (contraposée).',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'single_choice',
      prompt: 'Pour démontrer qu’un triangle n’est PAS rectangle, on utilise :',
      choices: ['la réciproque du théorème', 'la contraposée du théorème', 'le théorème de Thalès', 'la formule de l’aire'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'La contraposée dit : si l’égalité de Pythagore est fausse, alors le triangle n’est pas rectangle.',
      difficulty: 2,
    },
  ],
);
