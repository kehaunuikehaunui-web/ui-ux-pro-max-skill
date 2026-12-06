import { buildCourse } from './helpers.ts';

export default buildCourse(
  9,
  {
    subjectId: 'professionnel',
    title: 'Rédiger un e-mail professionnel efficace',
    summary: 'Structure, ton et bonnes pratiques pour des e-mails clairs, lus et suivis d’effet.',
    level: 'adulte',
    ageMin: 15,
    ageMax: 99,
    tags: ['communication', 'écrit professionnel', 'emploi'],
  },
  [
    {
      title: 'Une structure claire',
      durationMinutes: 6,
      keyPoints: [
        'Un objet précis qui résume la demande.',
        'Formule d’appel, message, action attendue, formule de politesse, signature.',
        'Un e-mail = un sujet.',
      ],
      content: `## L’objet : la première chose lue

Un bon objet permet de comprendre l’e-mail **sans l’ouvrir** :

- ❌ « Question » — ❌ « Urgent !!! »
- ✅ « Validation du devis n° 2024-118 avant vendredi »

## Les éléments indispensables

1. **Formule d’appel** : « Bonjour Madame Martin, »
2. **Contexte** en une phrase : « Suite à notre réunion de mardi, … »
3. **Message** : une idée par paragraphe court.
4. **Action attendue** et **échéance** : « Pourriez-vous me confirmer votre accord d’ici jeudi 12 h ? »
5. **Formule de politesse** : « Cordialement, » ou « Bien cordialement, »
6. **Signature** : prénom, nom, fonction, coordonnées.

> Un e-mail = un sujet. Si tu as deux demandes différentes, envoie deux e-mails : ils seront plus faciles à traiter et à retrouver.`,
    },
    {
      title: 'Le bon ton',
      durationMinutes: 5,
      keyPoints: [
        'Phrases courtes, vocabulaire précis, ton courtois.',
        'Pas de majuscules pour insister : elles donnent l’impression de crier.',
        'Toujours relire avant d’envoyer.',
      ],
      content: `## Clair et courtois

- Fais des **phrases courtes** et va à l’essentiel.
- Préfère les **mots précis** aux formules vagues : « le rapport de 8 pages » plutôt que « le document ».
- Reste **courtois**, même en cas de désaccord : l’écrit ne transmet ni le sourire ni l’intonation.

## Ce qu’il vaut mieux éviter

- Les **MAJUSCULES** : elles sont perçues comme si l’on **criait**.
- Les points d’exclamation en série, les émojis dans un contexte formel.
- Les formules trop familières (« Salut », « Bisous », « À plus »).

## Relire, toujours

Avant d’envoyer, vérifie : le destinataire, l’objet, l’orthographe, les **pièces jointes** annoncées… et le ton. Un e-mail envoyé ne se rattrape pas.`,
    },
    {
      title: 'Destinataires et bonnes pratiques',
      durationMinutes: 6,
      keyPoints: [
        'À : les personnes qui doivent agir ; Cc : celles à informer ; Cci : copie cachée.',
        '« Répondre à tous » seulement si tous sont concernés.',
        'Protéger les données personnelles et confidentielles.',
      ],
      content: `## À, Cc, Cci

| Champ | Pour qui ? |
|---|---|
| **À** | les personnes qui doivent **agir** ou répondre |
| **Cc** (copie carbone) | les personnes à **informer** ; tout le monde voit qu’elles sont en copie |
| **Cci** (copie carbone invisible) | des destinataires **cachés** aux autres (utile pour un envoi groupé, afin de ne pas diffuser les adresses) |

## Répondre à tous ?

N’utilise « Répondre à tous » que si **chaque personne** est concernée par ta réponse.

## Exemple complet

> **Objet :** Report de la réunion projet Alpha au 14 mars
>
> Bonjour à tous,
>
> La réunion projet Alpha prévue le 7 mars est reportée au **jeudi 14 mars, 10 h, salle 2**.
>
> Merci de me confirmer votre présence d’ici lundi.
>
> Cordialement,
> Camille Durand — Cheffe de projet`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Quel objet d’e-mail est le plus efficace ?',
      choices: ['Question', 'Urgent !!!', 'Validation du devis n° 2024-118 avant vendredi', 'Bonjour'],
      answer: { kind: 'single_choice', index: 2 },
      explanation: 'Il résume la demande et l’échéance : le destinataire sait quoi faire avant même d’ouvrir l’e-mail.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'multiple_choice',
      prompt: 'Quels éléments doivent figurer dans un e-mail professionnel ?',
      choices: ['Un objet précis', 'Une formule d’appel', 'Une signature', 'Des émojis à chaque phrase'],
      answer: { kind: 'multiple_choice', indices: [0, 1, 2] },
      explanation: 'Objet, formule d’appel et signature sont indispensables ; les émojis sont à éviter en contexte formel.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'true_false',
      prompt: 'Il vaut mieux traiter plusieurs sujets différents dans un même e-mail long.',
      choices: [],
      answer: { kind: 'true_false', value: false },
      explanation: 'Un e-mail = un sujet : c’est plus facile à traiter, à transférer et à retrouver.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'true_false',
      prompt: 'Écrire tout en MAJUSCULES est perçu comme crier.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'Les majuscules donnent une impression d’agressivité à l’écrit.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Quelle formule convient pour conclure un e-mail adressé à un client ?',
      choices: ['Bisous', 'Cordialement', 'À plus', 'Salut'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: '« Cordialement » (ou « Bien cordialement ») est la formule standard en contexte professionnel.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'single_choice',
      prompt: 'À quoi sert le champ « Cci » ?',
      choices: ['Mettre des destinataires en copie cachée', 'Ajouter une pièce jointe', 'Programmer l’envoi', 'Signer l’e-mail'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'Les destinataires en Cci ne sont pas visibles des autres : utile pour protéger les adresses.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'short_text',
      prompt: 'Quelle abréviation désigne la copie visible des autres destinataires ?',
      choices: [],
      answer: { kind: 'short_text', accepted: ['Cc'] },
      explanation: 'Cc signifie « copie carbone » : tout le monde voit qui est en copie.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'true_false',
      prompt: 'Il faut relire un e-mail (destinataires, pièces jointes, ton) avant de l’envoyer.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'Un e-mail envoyé ne se rattrape pas : la relecture évite la plupart des erreurs.',
      difficulty: 1,
    },
  ],
);
