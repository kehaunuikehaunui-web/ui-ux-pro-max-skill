import { buildCourse } from './helpers.ts';

export default buildCourse(
  4,
  {
    subjectId: 'sciences',
    title: 'La photosynthèse',
    summary: 'Comment les plantes fabriquent leur matière grâce à la lumière, et pourquoi c’est vital pour toute la planète.',
    level: 'college',
    ageMin: 11,
    ageMax: 16,
    tags: ['SVT', 'végétaux', 'énergie', 'respiration'],
  },
  [
    {
      title: 'Les plantes fabriquent leur matière',
      durationMinutes: 6,
      keyPoints: [
        'Les végétaux chlorophylliens sont autotrophes : ils produisent leur propre matière organique.',
        'Ils ont besoin de lumière, d’eau, de dioxyde de carbone et de sels minéraux.',
        'La photosynthèse a lieu dans les chloroplastes, grâce à la chlorophylle.',
      ],
      content: `## Des êtres vivants autotrophes

Contrairement aux animaux, qui doivent manger d’autres êtres vivants, les plantes vertes **fabriquent elles-mêmes** leur matière organique : on dit qu’elles sont **autotrophes**.

## Ce dont la plante a besoin

- de la **lumière** (source d’énergie) ;
- de l’**eau** et des **sels minéraux**, puisés dans le sol par les racines ;
- du **dioxyde de carbone** (CO₂), prélevé dans l’air par de minuscules orifices des feuilles, les **stomates**.

## Où cela se passe-t-il ?

Surtout dans les **feuilles**, à l’intérieur de petits éléments des cellules appelés **chloroplastes**. Ils contiennent un pigment vert, la **chlorophylle**, qui capte l’énergie de la lumière.

> C’est la chlorophylle qui donne leur couleur verte aux feuilles.`,
    },
    {
      title: 'Ce que produit la photosynthèse',
      durationMinutes: 7,
      keyPoints: [
        '6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂, en présence de lumière.',
        'Le glucose produit sert à fabriquer d’autres matières : amidon, cellulose…',
        'La photosynthèse rejette du dioxygène.',
      ],
      content: `## Le bilan

En présence de lumière, la plante transforme du dioxyde de carbone et de l’eau en **glucose** (un sucre) et rejette du **dioxygène** (O₂) :

\`\`\`
6 CO₂ + 6 H₂O  →(lumière)→  C₆H₁₂O₆ + 6 O₂
\`\`\`

- **Entrées** : dioxyde de carbone + eau (+ énergie lumineuse)
- **Sorties** : glucose + dioxygène

## Que devient le glucose ?

Le glucose est la « brique de base ». La plante l’utilise :

- comme **source d’énergie** pour vivre ;
- pour fabriquer de l’**amidon** (réserve, par exemple dans la pomme de terre) ;
- pour fabriquer de la **cellulose** (paroi des cellules, bois).

## Une expérience classique

Une plante d’aquarium (l’élodée) éclairée produit des **bulles** : c’est du dioxygène. Dans le noir, les bulles s’arrêtent : sans lumière, pas de photosynthèse.`,
    },
    {
      title: 'Photosynthèse et respiration',
      durationMinutes: 6,
      keyPoints: [
        'Les plantes respirent jour et nuit : elles consomment du dioxygène et rejettent du CO₂.',
        'Le jour, la photosynthèse l’emporte sur la respiration.',
        'La photosynthèse est à la base de presque toutes les chaînes alimentaires.',
      ],
      content: `## Les plantes respirent aussi

Comme tous les êtres vivants, les plantes **respirent**, **le jour comme la nuit** : elles consomment du dioxygène et rejettent du dioxyde de carbone.

- **Le jour** : la photosynthèse est plus intense que la respiration. Au total, la plante **rejette du dioxygène**.
- **La nuit** : sans lumière, il n’y a plus de photosynthèse ; il ne reste que la respiration.

## Pourquoi c’est vital pour nous

1. La photosynthèse produit l’essentiel du **dioxygène** que nous respirons (avec les algues des océans).
2. Elle est le point de départ des **chaînes alimentaires** : les herbivores mangent les plantes, les carnivores mangent les herbivores…
3. Elle **stocke du carbone** : les forêts et les océans captent une partie du CO₂ de l’atmosphère.

> Une plante laissée plusieurs jours dans le noir complet ne peut plus fabriquer de matière : elle finit par dépérir.`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Dans quels éléments de la cellule végétale se déroule la photosynthèse ?',
      choices: ['Le noyau', 'Les chloroplastes', 'Les mitochondries', 'La vacuole'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Les chloroplastes contiennent la chlorophylle qui capte l’énergie lumineuse.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'short_text',
      prompt: 'Quel pigment vert capte l’énergie de la lumière ?',
      choices: [],
      answer: { kind: 'short_text', accepted: ['chlorophylle', 'la chlorophylle'] },
      explanation: 'La chlorophylle, présente dans les chloroplastes, donne aussi leur couleur verte aux feuilles.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'multiple_choice',
      prompt: 'Qu’utilise la plante pour réaliser la photosynthèse ?',
      choices: ['La lumière', 'Le dioxyde de carbone', 'L’eau', 'Le dioxygène'],
      answer: { kind: 'multiple_choice', indices: [0, 1, 2] },
      explanation: 'Lumière, CO₂ et eau sont les entrées. Le dioxygène est au contraire produit.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Quel gaz la photosynthèse rejette-t-elle ?',
      choices: ['Le dioxygène', 'Le dioxyde de carbone', 'Le diazote', 'Le méthane'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'Bilan : 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂. Le dioxygène (O₂) est rejeté.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Quel sucre est directement produit par la photosynthèse ?',
      choices: ['Le glucose', 'Le lactose', 'Le sel', 'L’urée'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'Le glucose (C₆H₁₂O₆) est ensuite transformé en amidon ou en cellulose.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'numeric',
      prompt: 'Dans le bilan 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂, combien de molécules de dioxygène sont produites ?',
      choices: [],
      answer: { kind: 'numeric', value: 6 },
      explanation: 'Le coefficient devant O₂ est 6.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'true_false',
      prompt: 'Les plantes ne respirent que la nuit.',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: 'Elles respirent jour et nuit. Le jour, la photosynthèse, plus intense, masque la respiration.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'true_false',
      prompt: 'Une plante gardée plusieurs jours dans le noir complet ne peut pas réaliser la photosynthèse.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'La lumière est la source d’énergie indispensable à la photosynthèse.',
      difficulty: 1,
    },
  ],
);
