import { buildCourse } from './helpers.ts';

export default buildCourse(
  8,
  {
    subjectId: 'histoire-geo',
    title: 'La Révolution française (1789-1799)',
    summary: 'Des États généraux au coup d’État de Bonaparte : les grandes étapes d’une décennie qui a transformé la France.',
    level: 'college',
    ageMin: 12,
    ageMax: 99,
    tags: ['histoire', 'XVIIIe siècle', 'Révolution', '4e'],
  },
  [
    {
      title: '1789 : la fin de l’Ancien Régime',
      durationMinutes: 8,
      keyPoints: [
        'Société d’ordres : clergé, noblesse, tiers état.',
        '14 juillet 1789 : prise de la Bastille.',
        '4 août 1789 : abolition des privilèges ; 26 août : Déclaration des droits de l’homme et du citoyen.',
      ],
      content: `## Une société inégalitaire en crise

Sous l’Ancien Régime, la société est divisée en **trois ordres** : le **clergé**, la **noblesse** et le **tiers état** (plus de 95 % de la population). Les deux premiers ordres bénéficient de **privilèges**, notamment fiscaux.

À la fin des années 1780, le royaume est confronté à une grave **crise financière** et à des difficultés économiques (mauvaises récoltes, pain cher).

## L’année 1789

- **5 mai** : ouverture des **États généraux** à Versailles, convoqués par Louis XVI.
- **20 juin** : **serment du Jeu de paume** ; les députés du tiers état, devenus Assemblée nationale, jurent de donner une constitution à la France.
- **14 juillet** : **prise de la Bastille** à Paris, symbole de l’arbitraire royal.
- **Nuit du 4 août** : l’Assemblée **abolit les privilèges**.
- **26 août** : adoption de la **Déclaration des droits de l’homme et du citoyen** : « Les hommes naissent et demeurent libres et égaux en droits. »`,
    },
    {
      title: 'De la monarchie constitutionnelle à la République',
      durationMinutes: 7,
      keyPoints: [
        '1791 : première constitution écrite ; fuite du roi à Varennes.',
        '10 août 1792 : chute de la monarchie ; septembre 1792 : proclamation de la République.',
        '21 janvier 1793 : exécution de Louis XVI.',
      ],
      content: `## Une monarchie constitutionnelle (1791-1792)

La **Constitution de 1791** fait de la France une **monarchie constitutionnelle** : le roi partage le pouvoir avec une assemblée élue.

En **juin 1791**, Louis XVI tente de fuir à l’étranger mais il est arrêté à **Varennes**. La confiance entre le roi et les révolutionnaires est rompue.

## La guerre et la chute de la monarchie

- **Avril 1792** : la France déclare la guerre à l’Autriche.
- **10 août 1792** : les Parisiens prennent le palais des Tuileries ; le roi est suspendu, la monarchie s’effondre.
- **21-22 septembre 1792** : la nouvelle assemblée, la **Convention**, abolit la royauté ; la **République** est proclamée (début de l’an I).

## La mort du roi

Jugé par la Convention pour trahison, **Louis XVI** est guillotiné le **21 janvier 1793**.`,
    },
    {
      title: 'La Terreur et la fin de la Révolution',
      durationMinutes: 7,
      keyPoints: [
        '1793-1794 : la Terreur, menée par le Comité de salut public (Robespierre).',
        '27 juillet 1794 (9 thermidor an II) : chute de Robespierre.',
        '1795-1799 : le Directoire ; 9 novembre 1799 (18 brumaire) : coup d’État de Bonaparte.',
      ],
      content: `## La Terreur (1793-1794)

Face aux guerres extérieures et aux révoltes intérieures (comme en Vendée), la Convention met en place un gouvernement d’exception. Le **Comité de salut public**, où **Robespierre** joue un rôle majeur, mène une politique de répression : c’est la **Terreur**. Des milliers de suspects sont exécutés.

Le **9 thermidor an II** (**27 juillet 1794**), Robespierre est renversé puis guillotiné.

## Le Directoire (1795-1799)

Une nouvelle constitution confie le pouvoir exécutif à cinq **directeurs**. Le régime est fragile, menacé à la fois par les royalistes et par les jacobins, et dépend de plus en plus de l’armée.

## La fin de la Révolution

Le **18 brumaire an VIII** (**9 novembre 1799**), le général **Napoléon Bonaparte** prend le pouvoir par un coup d’État : c’est le début du **Consulat**, et la fin de la période révolutionnaire.

> Héritages durables : souveraineté nationale, égalité devant la loi, droits de l’homme, abolition des privilèges.`,
    },
  ],
  [
    {
      lesson: 1,
      type: 'numeric',
      prompt: 'En quelle année a eu lieu la prise de la Bastille ?',
      choices: [],
      answer: { kind: 'numeric', value: 1789 },
      explanation: 'La Bastille est prise le 14 juillet 1789.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'multiple_choice',
      prompt: 'Quels étaient les trois ordres de la société d’Ancien Régime ?',
      choices: ['Le clergé', 'La noblesse', 'Le tiers état', 'Les sans-culottes'],
      answer: { kind: 'multiple_choice', indices: [0, 1, 2] },
      explanation: 'Clergé, noblesse et tiers état. Les sans-culottes sont des révolutionnaires parisiens, pas un ordre.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'single_choice',
      prompt: 'Quel texte est adopté le 26 août 1789 ?',
      choices: ['Le Code civil', 'La Déclaration des droits de l’homme et du citoyen', 'La Constitution de 1958', 'L’édit de Nantes'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'La DDHC proclame notamment l’égalité en droits et la souveraineté de la nation.',
      difficulty: 1,
    },
    {
      lesson: 1,
      type: 'true_false',
      prompt: 'Pendant la nuit du 4 août 1789, l’Assemblée abolit les privilèges.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'C’est la fin juridique de la société d’ordres.',
      difficulty: 1,
    },
    {
      lesson: 2,
      type: 'single_choice',
      prompt: 'Où Louis XVI est-il arrêté lors de sa fuite en juin 1791 ?',
      choices: ['À Varennes', 'À Versailles', 'À Marseille', 'À Lyon'],
      answer: { kind: 'single_choice', index: 0 },
      explanation: 'L’arrestation à Varennes ruine la confiance envers le roi.',
      difficulty: 2,
    },
    {
      lesson: 2,
      type: 'numeric',
      prompt: 'En quelle année Louis XVI est-il exécuté ?',
      choices: [],
      answer: { kind: 'numeric', value: 1793 },
      explanation: 'Il est guillotiné le 21 janvier 1793.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'true_false',
      prompt: 'La Terreur est une période de répression menée notamment par le Comité de salut public.',
      choices: [],
      answer: { kind: 'true_false', value: true },
      explanation: 'De 1793 à 1794, sous l’influence de Robespierre.',
      difficulty: 1,
    },
    {
      lesson: 3,
      type: 'single_choice',
      prompt: 'Qui met fin au Directoire par un coup d’État en 1799 ?',
      choices: ['Robespierre', 'Napoléon Bonaparte', 'Danton', 'La Fayette'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Le coup d’État du 18 brumaire an VIII (9 novembre 1799) ouvre le Consulat.',
      difficulty: 1,
    },
  ],
);
