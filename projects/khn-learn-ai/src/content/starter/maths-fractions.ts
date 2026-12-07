import { buildCourse } from './helpers.ts';

export default buildCourse(
  1,
  {
    subjectId: 'maths',
    title: 'Les fractions sans peine',
    summary: 'Comprendre ce que représente une fraction, la simplifier, comparer des fractions et calculer avec elles.',
    level: 'college',
    ageMin: 10,
    ageMax: 14,
    tags: ['fractions', 'calcul', '6e', '5e'],
  },
  [
    {
      title: 'Comprendre une fraction',
      durationMinutes: 6,
      keyPoints: [
        'Le dénominateur indique en combien de parts égales on partage l’unité.',
        'Le numérateur indique combien de parts on prend.',
        'Multiplier ou diviser le numérateur et le dénominateur par un même nombre non nul donne une fraction égale.',
      ],
      content: `## Une fraction, c’est un partage

Une **fraction** s’écrit avec deux nombres séparés par un trait : par exemple **3/4** (« trois quarts »).

- Le nombre du bas, le **dénominateur** (ici 4), indique en combien de **parts égales** on partage l’unité.
- Le nombre du haut, le **numérateur** (ici 3), indique **combien de parts** on prend.

> Une pizza coupée en 4 parts égales : si tu en manges 3, tu as mangé 3/4 de la pizza.

## Fraction d’une quantité

Pour prendre une fraction d’une quantité, on **divise par le dénominateur** puis on **multiplie par le numérateur**.

- 3/4 de 20 : 20 ÷ 4 = 5, puis 5 × 3 = **15**.
- 2/5 de 30 : 30 ÷ 5 = 6, puis 6 × 2 = **12**.

## Des fractions égales

Si on multiplie (ou divise) le numérateur **et** le dénominateur par le **même nombre non nul**, on obtient une fraction **égale** :

- 1/2 = 2/4 = 3/6 = 50/100
- 6/9 = 2/3 (on a divisé en haut et en bas par 3)

C’est la propriété la plus utile pour la suite : elle permet de simplifier et de comparer.`,
    },
    {
      title: 'Simplifier et comparer',
      durationMinutes: 7,
      keyPoints: [
        'Simplifier, c’est diviser numérateur et dénominateur par un diviseur commun.',
        'Une fraction est irréductible quand on ne peut plus la simplifier.',
        'Pour comparer, on met les fractions au même dénominateur.',
      ],
      content: `## Simplifier une fraction

Simplifier une fraction, c’est trouver une fraction **égale** avec des nombres plus petits. On divise le numérateur et le dénominateur par un **diviseur commun**.

Exemple : 12/18. Les deux nombres sont divisibles par 6 :

- 12 ÷ 6 = 2
- 18 ÷ 6 = 3

Donc **12/18 = 2/3**. On ne peut plus simplifier 2/3 : elle est **irréductible**.

> Astuce : tu peux simplifier en plusieurs étapes (par 2, puis par 3…). Le résultat final sera le même.

## Comparer des fractions

**Même dénominateur** : la plus grande fraction est celle qui a le plus grand numérateur. 5/7 > 3/7.

**Dénominateurs différents** : on les met au **même dénominateur**.

Comparer 2/3 et 3/5 :

- 2/3 = 10/15 (on multiplie par 5 en haut et en bas)
- 3/5 = 9/15 (on multiplie par 3 en haut et en bas)

Comme 10/15 > 9/15, on conclut que **2/3 > 3/5**.

On peut aussi calculer les valeurs décimales : 2/3 ≈ 0,667 et 3/5 = 0,6.`,
    },
    {
      title: 'Calculer avec des fractions',
      durationMinutes: 8,
      keyPoints: [
        'Pour additionner ou soustraire, il faut le même dénominateur.',
        'On n’additionne jamais les dénominateurs entre eux.',
        'Pour multiplier : numérateur × numérateur et dénominateur × dénominateur.',
      ],
      content: `## Additionner et soustraire

**Même dénominateur** : on additionne (ou soustrait) les numérateurs et on **garde** le dénominateur.

- 2/7 + 3/7 = **5/7**
- 5/9 − 1/9 = **4/9**

**Dénominateurs différents** : on commence par mettre les fractions au même dénominateur.

1/2 + 1/3 = 3/6 + 2/6 = **5/6**

> Erreur fréquente : 1/2 + 1/3 n’est **pas** 2/5. On n’additionne jamais les dénominateurs !

## Multiplier

On multiplie les numérateurs entre eux et les dénominateurs entre eux :

2/3 × 3/5 = (2 × 3)/(3 × 5) = 6/15 = **2/5** (après simplification par 3).

## En résumé

| Opération | Méthode |
|---|---|
| Addition / soustraction | même dénominateur, puis on opère sur les numérateurs |
| Multiplication | haut × haut, bas × bas |
| Toujours | simplifier le résultat si possible |`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Dans la fraction 3/7, quel nombre est le dénominateur ?',
      choices: ['3', '7', '10', '21'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Le dénominateur est le nombre du bas : il indique en combien de parts égales on partage l’unité (ici 7).',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'numeric',
      prompt: 'Combien font 3/4 de 20 ?',
      choices: [],
      answer: { kind: 'numeric', value: 15 },
      explanation: '20 ÷ 4 = 5, puis 5 × 3 = 15.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'true_false',
      prompt: '2/4 et 1/2 sont deux fractions égales.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'En divisant le numérateur et le dénominateur de 2/4 par 2, on obtient 1/2.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Quelle est la forme irréductible de 12/18 ?',
      choices: ['6/9', '2/3', '4/6', '3/2'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: '12 et 18 sont tous deux divisibles par 6 : 12/18 = 2/3, qui ne se simplifie plus. 6/9 et 4/6 sont égales mais pas irréductibles.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'multiple_choice',
      prompt: 'Quelles fractions sont égales à 3/4 ?',
      choices: ['6/8', '9/12', '3/8', '12/16'],
      answer: { kind: 'multiple_choice', indices: [0, 1, 3] },
      explanation: '6/8, 9/12 et 12/16 s’obtiennent en multipliant 3 et 4 par 2, 3 et 4. 3/8 vaut la moitié de 3/4.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Quelle est la plus grande de ces fractions ?',
      choices: ['3/5', '2/3', '1/2', '4/7'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'En valeurs décimales : 3/5 = 0,6 ; 2/3 ≈ 0,667 ; 1/2 = 0,5 ; 4/7 ≈ 0,571. La plus grande est 2/3.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'numeric',
      prompt: 'Calcule 1/2 + 1/3. Donne le résultat sous forme de fraction (par exemple 4/7).',
      choices: [],
      answer: { kind: 'numeric', value: 5 / 6, tolerance: 0.0005 },
      explanation: 'Même dénominateur 6 : 1/2 = 3/6 et 1/3 = 2/6, donc 3/6 + 2/6 = 5/6.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'numeric',
      prompt: 'Calcule 2/3 × 3/5. Donne une fraction simplifiée ou un nombre décimal.',
      choices: [],
      answer: { kind: 'numeric', value: 0.4, tolerance: 0.0005 },
      explanation: '2/3 × 3/5 = 6/15 = 2/5 = 0,4.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'true_false',
      prompt: 'Pour additionner 1/4 et 1/6, il suffit d’additionner les numérateurs et les dénominateurs : on obtient 2/10.',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: 'On n’additionne jamais les dénominateurs. 1/4 + 1/6 = 3/12 + 2/12 = 5/12.',
      difficulty: 1,
    },
  ],
);
