import { buildCourse } from './helpers.ts';

export default buildCourse(
  5,
  {
    subjectId: 'langues',
    title: 'Anglais : présent simple ou présent continu ?',
    summary: 'Choisir le bon présent en anglais : habitudes et vérités générales, ou action en cours.',
    level: 'college',
    ageMin: 11,
    ageMax: 99,
    tags: ['anglais', 'grammaire', 'temps', 'A2'],
  },
  [
    {
      title: 'Le présent simple',
      durationMinutes: 6,
      keyPoints: [
        'Habitudes, faits généraux, vérités permanentes.',
        'À la 3e personne du singulier, on ajoute -s : she works.',
        'Négation et question avec do / does.',
      ],
      content: `## Quand l’utiliser ?

Le **présent simple** sert à parler :

- d’**habitudes** : *I walk to school every day.*
- de **faits généraux** : *Water boils at 100 °C.*
- de **situations permanentes** : *She lives in Lyon.*

Indices fréquents : *always, usually, often, sometimes, never, every day, on Mondays*.

## Formation

| Forme | Exemple |
|---|---|
| affirmative | I **work** / she **works** |
| négative | I **don’t** work / she **doesn’t** work |
| question | **Do** you work? / **Does** she work? |

> À la 3e personne du singulier (he, she, it), on ajoute **-s** au verbe… mais **pas** après *doesn’t* : *She doesn’t work* (et non *doesn’t works*).`,
    },
    {
      title: 'Le présent continu',
      durationMinutes: 6,
      keyPoints: [
        'Action en cours au moment où l’on parle, ou situation temporaire.',
        'Formation : be (am / is / are) + verbe en -ing.',
        'Les verbes d’état (know, like, want…) ne s’emploient généralement pas au continu.',
      ],
      content: `## Quand l’utiliser ?

Le **présent continu** (ou progressif) décrit :

- une action **en train de se dérouler** : *Look! It is raining.*
- une situation **temporaire** : *I’m staying with my aunt this week.*

Indices fréquents : *now, right now, at the moment, look!, listen!, today, this week*.

## Formation : be + V-ing

| Forme | Exemple |
|---|---|
| affirmative | I **am** work**ing** / he **is** work**ing** / they **are** work**ing** |
| négative | she **isn’t** working |
| question | **Are** you working? |

## Les verbes d’état

Certains verbes expriment un état, pas une action : *know, like, love, hate, want, need, believe, understand*. On les emploie normalement **au présent simple** :

- ✅ *I know the answer.* — ❌ *I am knowing the answer.*`,
    },
    {
      title: 'Bien choisir, sans fautes',
      durationMinutes: 6,
      keyPoints: [
        'Habitude → présent simple ; en ce moment → présent continu.',
        'Orthographe du -ing : make → making, run → running, lie → lying.',
      ],
      content: `## Comparer

- *I **play** tennis on Saturdays.* → habitude (présent simple)
- *I**’m playing** tennis right now.* → action en cours (présent continu)
- *He usually **drinks** tea, but today he**’s drinking** coffee.* → habitude **vs** exception temporaire

## L’orthographe du -ing

- La plupart des verbes : *work → working*
- **-e** final muet supprimé : *make → making, write → writing*
- Consonne doublée (verbe court en consonne-voyelle-consonne) : *run → running, sit → sitting, swim → swimming*
- **-ie** devient **-y** : *lie → lying, die → dying*

## Erreurs fréquentes

- ❌ *He don’t like coffee* → ✅ *He **doesn’t** like coffee*
- ❌ *Does she plays?* → ✅ *Does she **play**?*
- ❌ *I am wanting a drink* → ✅ *I **want** a drink*`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'She ___ to work every day.',
      choices: ['go', 'goes', 'is going', 'going'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Habitude (every day) → présent simple ; 3e personne du singulier → « goes ».',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'true_false',
      prompt: 'La phrase « He don’t like coffee » est correcte.',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: 'À la 3e personne du singulier, on utilise « doesn’t » : He doesn’t like coffee.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'short_text',
      prompt: 'Complète avec un seul mot : « ___ you speak Spanish? »',
      choices: [],
      answer: { kind: 'short_text', accepted: ['Do'] },
      explanation: 'Question au présent simple avec « you » → auxiliaire « Do ».',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Look! It ___ .',
      choices: ['rains', 'is raining', 'rain', 'raining'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: '« Look! » signale une action en cours → présent continu : is raining.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'I ___ the answer.',
      choices: ['know', 'am knowing', 'knows', 'knowing'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: '« know » est un verbe d’état : il s’emploie au présent simple.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'multiple_choice',
      prompt: 'Quels verbes sont des verbes d’état (rarement employés au présent continu) ?',
      choices: ['know', 'like', 'run', 'want'],
      answer: { kind: 'multiple_choice', indices: [0, 1, 3] },
      explanation: 'know, like et want expriment un état. « run » est un verbe d’action.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'short_text',
      prompt: 'Écris la forme en -ing du verbe « run ».',
      choices: [],
      answer: { kind: 'short_text', accepted: ['running'], strict: true },
      explanation: 'Verbe court terminé par consonne-voyelle-consonne : on double la consonne → running.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'single_choice',
      prompt: 'Quelle phrase décrit une habitude ?',
      choices: ['I usually walk to school.', 'I am walking to school now.', 'Look, I’m walking!', 'I’m walking at the moment.'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: '« usually » indique une habitude → présent simple.',
      difficulty: 1,
    },
  ],
);
