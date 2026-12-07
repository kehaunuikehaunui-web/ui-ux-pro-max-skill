import type { Question } from '@shared/contracts';

import { buildSummarySheetMarkdown, expectedAnswer, responseText } from '../revision-builders';

const labels = { true: 'Vrai', false: 'Faux' };
const base = { lessonId: null, explanation: '', difficulty: 2 as const, position: 0, prompt: 'Q' };
const q = (id: string, rest: Partial<Question>): Question => ({ id, choices: [], ...base, ...rest }) as Question;

const single = q('s', { type: 'single_choice', choices: ['A', 'B', 'C'], answer: { kind: 'single_choice', index: 1 } });
const multi = q('m', { type: 'multiple_choice', choices: ['A', 'B', 'C'], answer: { kind: 'multiple_choice', indices: [0, 2] } });
const tf = q('t', { type: 'true_false', answer: { kind: 'true_false', value: false } });
const text = q('x', { type: 'short_text', answer: { kind: 'short_text', accepted: ['photosynthèse', 'photosynthese'] } });
const num = q('n', { type: 'numeric', answer: { kind: 'numeric', value: 9.81, tolerance: 0.05 } });

describe('expectedAnswer', () => {
  it('describes every answer kind', () => {
    expect(expectedAnswer(single, labels)).toBe('B');
    expect(expectedAnswer(multi, labels)).toBe('A · C');
    expect(expectedAnswer(tf, labels)).toBe('Faux');
    expect(expectedAnswer(text, labels)).toBe('photosynthèse');
    expect(expectedAnswer(num, labels)).toBe('9.81 (± 0.05)');
  });
});

describe('responseText', () => {
  it('returns the learner answer as text', () => {
    expect(responseText(single, { kind: 'single_choice', index: 2 }, labels)).toBe('C');
    expect(responseText(multi, { kind: 'multiple_choice', indices: [1, 2] }, labels)).toBe('B · C');
    expect(responseText(tf, { kind: 'true_false', value: true }, labels)).toBe('Vrai');
    expect(responseText(text, { kind: 'short_text', text: '  chlorophylle ' }, labels)).toBe('chlorophylle');
    expect(responseText(num, { kind: 'numeric', text: '9,8' }, labels)).toBe('9,8');
  });

  it('returns an empty string when unanswered', () => {
    expect(responseText(single, undefined, labels)).toBe('');
    expect(responseText(single, { kind: 'single_choice', index: null }, labels)).toBe('');
    expect(responseText(tf, { kind: 'true_false', value: null }, labels)).toBe('');
    expect(responseText(multi, { kind: 'multiple_choice', indices: [] }, labels)).toBe('');
  });
});

describe('buildSummarySheetMarkdown', () => {
  const sheetLabels = { summary: 'Résumé', keyPoints: 'Points clés', glossary: 'Vocabulaire' };

  it('builds summary, key points and glossary sections', () => {
    const md = buildSummarySheetMarkdown(
      {
        title: ' La photosynthèse ',
        summary_markdown: 'Les plantes produisent du **glucose**.\n',
        key_points: ['Lumière nécessaire', ' '],
        glossary: [
          { term: 'Chlorophylle', definition: 'Pigment vert.' },
          { term: '', definition: 'ignoré' },
        ],
      },
      sheetLabels,
    );
    expect(md).toBe(
      [
        '# La photosynthèse',
        '',
        '## Résumé',
        '',
        'Les plantes produisent du **glucose**.',
        '',
        '## Points clés',
        '',
        '- Lumière nécessaire',
        '',
        '## Vocabulaire',
        '',
        '- **Chlorophylle** : Pigment vert.',
      ].join('\n'),
    );
  });

  it('omits empty sections', () => {
    const md = buildSummarySheetMarkdown({ title: 'T', summary_markdown: 'Texte.', key_points: [], glossary: [] }, sheetLabels);
    expect(md).toBe('# T\n\n## Résumé\n\nTexte.');
  });
});
