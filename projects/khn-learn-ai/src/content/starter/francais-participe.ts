import { buildCourse } from './helpers.ts';

export default buildCourse(
  3,
  {
    subjectId: 'francais',
    title: 'L’accord du participe passé',
    summary: 'Les trois règles essentielles pour accorder le participe passé avec être, avec avoir et sans auxiliaire.',
    level: 'college',
    ageMin: 10,
    ageMax: 15,
    tags: ['orthographe', 'grammaire', 'participe passé'],
  },
  [
    {
      title: 'Avec l’auxiliaire « être »',
      durationMinutes: 6,
      keyPoints: [
        'Avec être, le participe passé s’accorde en genre et en nombre avec le sujet.',
        'Féminin : on ajoute -e ; pluriel : on ajoute -s.',
      ],
      content: `## La règle

Employé avec l’auxiliaire **être**, le participe passé s’accorde en **genre** et en **nombre** avec le **sujet**.

- Le train est **parti**. (masculin singulier)
- La voiture est **partie**. (féminin singulier)
- Les enfants sont **partis**. (masculin pluriel)
- Mes sœurs sont **parties**. (féminin pluriel)

## Comment faire ?

1. Je repère l’auxiliaire **être** (suis, es, est, sommes, êtes, sont, était, sera…).
2. Je cherche le **sujet** : « Qui est-ce qui est parti ? »
3. J’accorde le participe passé avec ce sujet.

> Attention aux sujets éloignés ou inversés : « Hier sont **arrivées** mes cousines. » Qui est-ce qui est arrivé ? *mes cousines* → féminin pluriel.`,
    },
    {
      title: 'Avec l’auxiliaire « avoir »',
      durationMinutes: 8,
      keyPoints: [
        'Avec avoir, le participe passé ne s’accorde jamais avec le sujet.',
        'Il s’accorde avec le COD seulement si celui-ci est placé avant le verbe.',
        'Les COD placés avant sont souvent « que », « l’ », « la », « les ».',
      ],
      content: `## La règle

Avec l’auxiliaire **avoir**, le participe passé **ne s’accorde jamais avec le sujet**.

- Elles ont **mangé**. (pas d’accord avec « elles »)

Il s’accorde avec le **complément d’objet direct (COD)** uniquement si ce COD est placé **avant** le verbe.

## COD après le verbe : pas d’accord

- J’ai mangé **les pommes**. → « mangé » ne s’accorde pas.

## COD avant le verbe : accord

- Les pommes **que** j’ai mangé**es** sont délicieuses. (que = les pommes)
- Ces pommes, je **les** ai mangé**es**.
- Cette robe, je **l’**ai acheté**e** hier.

## Méthode

1. Je repère l’auxiliaire **avoir**.
2. Je pose la question « … quoi ? » après le verbe pour trouver le COD.
3. Le COD est-il **avant** le verbe ? Si oui, j’accorde avec lui ; sinon, je n’accorde pas.`,
    },
    {
      title: 'Sans auxiliaire, et les bonnes astuces',
      durationMinutes: 6,
      keyPoints: [
        'Sans auxiliaire, le participe passé s’accorde comme un adjectif, avec le nom.',
        'Remplacer par « pris/prise » permet d’entendre l’accord.',
        'Remplacer par « vendu/vendre » permet de choisir entre -é et -er.',
      ],
      content: `## Employé seul, comme un adjectif

Sans auxiliaire, le participe passé s’accorde avec le **nom** auquel il se rapporte, comme un adjectif :

- une porte **fermée**, des volets **fermés**, des fenêtres **ouvertes**.

## Astuce 1 : entendre l’accord

Remplace le verbe par un verbe du 3e groupe dont le participe s’entend au féminin, comme **prendre** (pris / prise) ou **faire** (fait / faite) :

- « La lettre que j’ai écrit… » → « La lettre que j’ai **prise** » : on entend l’accord, donc on écrit **écrite**.

## Astuce 2 : é ou er ?

Remplace par **vendu** / **vendre** :

- « Il a mang… » → « il a **vendu** » → participe passé : **mangé**.
- « Il va mang… » → « il va **vendre** » → infinitif : **manger**.

## Récapitulatif

| Cas | S’accorde avec… |
|---|---|
| avec **être** | le sujet |
| avec **avoir** | le COD, s’il est placé avant |
| **sans auxiliaire** | le nom |`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Complète : « Mes sœurs sont ___ hier soir. »',
      choices: ['arrivé', 'arrivés', 'arrivées', 'arriver'],
      answer: { kind: 'single_choice', index: 2 },
      explanation: 'Avec être, on accorde avec le sujet « mes sœurs » : féminin pluriel, donc « arrivées ».',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'short_text',
      prompt: 'Corrige l’erreur dans « Ils sont venu. » Écris seulement le participe passé correct.',
      choices: [],
      answer: { kind: 'short_text', accepted: ['venus'], strict: true },
      explanation: 'Avec être, accord avec le sujet « ils » (masculin pluriel) : « venus ».',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'true_false',
      prompt: 'Dans « Elles ont mangé des cerises », le participe passé « mangé » s’accorde avec « Elles ».',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: 'Avec avoir, le participe passé ne s’accorde jamais avec le sujet. Le COD « des cerises » est après le verbe : pas d’accord.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Complète : « Les lettres que j’ai ___ sont sur la table. »',
      choices: ['écrit', 'écrite', 'écrits', 'écrites'],
      answer: { kind: 'single_choice', index: 3 },
      explanation: 'Le COD « que » (mis pour « les lettres ») est placé avant le verbe : accord au féminin pluriel, « écrites ».',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Complète : « Cette robe, je l’ai ___ hier. »',
      choices: ['acheté', 'achetée', 'achetés', 'acheter'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: '« l’ » remplace « cette robe » et se trouve avant le verbe : accord au féminin singulier.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Avec l’auxiliaire « avoir », le participe passé s’accorde avec :',
      choices: ['le sujet', 'le COD placé avant le verbe', 'le COD placé après le verbe', 'jamais rien'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'C’est la règle de l’accord avec avoir : seulement avec un COD placé avant le verbe.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'short_text',
      prompt: 'Écris le participe passé du verbe « prendre » au féminin singulier.',
      choices: [],
      answer: { kind: 'short_text', accepted: ['prise'], strict: true },
      explanation: 'Pris au masculin, prise au féminin : c’est le verbe idéal pour entendre l’accord.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'multiple_choice',
      prompt: 'Quelles phrases sont correctement accordées ?',
      choices: ['Les enfants sont sortis.', 'Les pommes que j’ai cueilli sont mûres.', 'Une fenêtre ouverte.', 'Nous avons chantées.'],
      answer: { kind: 'multiple_choice', indices: [0, 2] },
      explanation: '« sortis » s’accorde avec le sujet (être) ; « ouverte » avec le nom. Il faudrait « cueillies » (COD « que » avant) et « chanté » (avoir, pas de COD avant).',
      difficulty: 3,
    },
  ],
);
