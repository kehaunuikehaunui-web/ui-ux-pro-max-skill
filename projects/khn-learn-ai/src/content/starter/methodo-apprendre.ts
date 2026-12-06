import { buildCourse } from './helpers.ts';

export default buildCourse(
  7,
  {
    subjectId: 'methodologie',
    title: 'Apprendre à apprendre',
    summary: 'Les méthodes validées par la recherche pour mémoriser durablement et rester concentré.',
    level: 'college',
    ageMin: 10,
    ageMax: 99,
    tags: ['mémoire', 'révisions', 'concentration', 'méthode'],
  },
  [
    {
      title: 'Se tester plutôt que relire',
      durationMinutes: 5,
      keyPoints: [
        'Récupérer une information en mémoire renforce son souvenir (effet de test).',
        'Relire donne une illusion de maîtrise.',
        'Questions, flashcards et quiz sont des outils de récupération active.',
      ],
      content: `## L’illusion de la relecture

Relire son cours donne une impression de facilité : le texte nous paraît **familier**. Mais reconnaître une information n’est pas la même chose que savoir la **retrouver** seul.

## La récupération active

Chaque fois que tu vas **chercher une information dans ta mémoire** (sans regarder), tu la rends plus solide. Les chercheurs appellent cela l’**effet de test**.

Concrètement :

- ferme ton cours et **réponds à des questions** ;
- utilise des **flashcards** (question d’un côté, réponse de l’autre) ;
- **explique** la notion à voix haute, comme si tu l’enseignais ;
- fais les **quiz** de l’application, même si tu crois savoir.

> Se tromper pendant l’entraînement n’est pas grave : c’est même utile, si tu lis ensuite la correction.`,
    },
    {
      title: 'Espacer ses révisions',
      durationMinutes: 6,
      keyPoints: [
        'On oublie vite après un apprentissage : c’est la courbe de l’oubli (Ebbinghaus).',
        'Revoir à intervalles croissants consolide durablement.',
        'Mieux vaut plusieurs courtes séances qu’une longue séance la veille.',
      ],
      content: `## La courbe de l’oubli

À la fin du XIXe siècle, le psychologue allemand **Hermann Ebbinghaus** a montré que l’on oublie **très vite** ce que l’on vient d’apprendre, puis de plus en plus lentement.

## La répétition espacée

Chaque révision « remet à niveau » le souvenir et le fait durer plus longtemps. On peut donc espacer de plus en plus les révisions, par exemple :

- le lendemain (J+1),
- puis 3 jours plus tard,
- puis une semaine, deux semaines, un mois…

C’est exactement ce que fait la rubrique **Réviser** de KHN LEARN AI : chaque carte revient au moment où tu risques de l’oublier.

> Bachoter la veille fonctionne un peu pour le lendemain… mais presque tout est oublié une semaine plus tard.`,
    },
    {
      title: 'Organiser son travail',
      durationMinutes: 6,
      keyPoints: [
        'Pomodoro : 25 minutes de travail concentré, puis 5 minutes de pause.',
        'Après 4 sessions, une pause longue de 15 à 30 minutes.',
        'Le multitâche nuit à la concentration ; le sommeil consolide la mémoire.',
      ],
      content: `## La technique Pomodoro

1. Choisis **une seule tâche** précise (« faire les exercices 3 et 4 »).
2. Travaille **25 minutes** sans interruption.
3. Fais une **pause de 5 minutes** (bouge, bois de l’eau).
4. Après **4 sessions**, prends une **pause longue** de 15 à 30 minutes.

## Protéger sa concentration

- **Coupe les notifications** et éloigne le téléphone.
- Évite le **multitâche** : passer d’une tâche à l’autre fait perdre du temps et de l’attention.
- Fixe-toi un **objectif précis** pour chaque séance.

## Le sommeil, allié de la mémoire

Pendant le sommeil, le cerveau **consolide** ce qui a été appris dans la journée. Réviser un peu chaque jour et bien dormir est plus efficace qu’une nuit blanche avant un examen.`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Quelle méthode est la plus efficace pour mémoriser durablement ?',
      choices: ['Relire plusieurs fois', 'Se tester régulièrement', 'Surligner tout le cours', 'Tout apprendre la veille'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Récupérer activement l’information (se tester) renforce le souvenir : c’est l’effet de test.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'true_false',
      prompt: 'Relire passivement son cours est aussi efficace que se tester.',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: 'La relecture crée un sentiment de familiarité, mais se tester est nettement plus efficace pour retenir.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'true_false',
      prompt: 'Espacer ses révisions dans le temps aide à mieux retenir.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'C’est le principe de la répétition espacée.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Qui a mis en évidence la « courbe de l’oubli » ?',
      choices: ['Hermann Ebbinghaus', 'Jean Piaget', 'Marie Curie', 'Albert Einstein'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'Hermann Ebbinghaus, psychologue allemand, a publié ses travaux sur la mémoire en 1885.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'numeric',
      prompt: 'Dans la technique Pomodoro classique, combien de minutes dure une session de travail ?',
      choices: [],
      answer: { kind: 'numeric', value: 25 },
      explanation: '25 minutes de travail, puis 5 minutes de pause.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'single_choice',
      prompt: 'Après 4 sessions Pomodoro, on prend :',
      choices: ['une pause longue (15 à 30 minutes)', 'aucune pause', 'une pause d’une minute', 'une nuit de sommeil'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'La pause longue permet de récupérer avant un nouveau cycle.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'multiple_choice',
      prompt: 'Quelles pratiques favorisent la concentration ?',
      choices: ['Couper les notifications', 'Faire plusieurs tâches à la fois', 'Se fixer un objectif précis', 'Faire des pauses régulières'],
      answer: { kind: 'multiple_choice', indices: [0, 2, 3] },
      explanation: 'Le multitâche disperse l’attention ; les trois autres pratiques la protègent.',
      difficulty: 2,
    },
    {
      lesson: 3,
      type: 'true_false',
      prompt: 'Le sommeil joue un rôle dans la consolidation de la mémoire.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'Pendant le sommeil, le cerveau consolide les apprentissages de la journée.',
      difficulty: 1,
    },
  ],
);
