import type { Question } from '@shared/contracts';

import {
  buildHistory,
  computeQuizResult,
  emptyResponse,
  gradeOutOf20,
  gradeQuestion,
  isAnswered,
  levenshtein,
  matchesShortText,
  normalizeText,
  parseNumber,
  smartOrder,
} from '../quiz';

const base = { lessonId: null, explanation: 'Parce que.', difficulty: 2 as const };
const q = (id: string, rest: Partial<Question>): Question =>
  ({ id, position: 0, prompt: `Q ${id}`, choices: [], ...base, ...rest }) as Question;

const single = q('s', { type: 'single_choice', choices: ['A', 'B', 'C'], answer: { kind: 'single_choice', index: 1 } });
const multi = q('m', {
  type: 'multiple_choice',
  choices: ['A', 'B', 'C', 'D'],
  answer: { kind: 'multiple_choice', indices: [0, 2] },
});
const tf = q('t', { type: 'true_false', answer: { kind: 'true_false', value: false } });
const text = q('x', { type: 'short_text', answer: { kind: 'short_text', accepted: ['photosynthèse'] } });
const num = q('n', { type: 'numeric', answer: { kind: 'numeric', value: 3.5 } });
const numTol = q('nt', { type: 'numeric', answer: { kind: 'numeric', value: 9.81, tolerance: 0.05 } });

describe('normalizeText', () => {
  it('strips accents, case, punctuation and extra spaces', () => {
    expect(normalizeText('  Élève,  CHÂTEAU !  ')).toBe('eleve chateau');
    expect(normalizeText('l’arbre')).toBe("l'arbre");
  });
});

describe('levenshtein', () => {
  it('computes edit distance', () => {
    expect(levenshtein('chat', 'chat')).toBe(0);
    expect(levenshtein('chat', 'chats')).toBe(1);
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
  });
});

describe('matchesShortText', () => {
  it('accepts accents/case variations and small typos on long words', () => {
    expect(matchesShortText('Photosynthese', ['photosynthèse'])).toBe(true);
    expect(matchesShortText('photosyntèse', ['photosynthèse'])).toBe(true); // 1 typo, long word
  });
  it('requires exact match for short answers and numbers', () => {
    expect(matchesShortText('chien', ['chat'])).toBe(false);
    expect(matchesShortText('cat', ['car'])).toBe(false);
    expect(matchesShortText('1789', ['1788'])).toBe(false);
    expect(matchesShortText('1789', ['1789'])).toBe(true);
  });
  it('rejects empty answers', () => {
    expect(matchesShortText('   ', ['x'])).toBe(false);
  });
  it('strict mode keeps accents and refuses typos (spelling exercises)', () => {
    expect(matchesShortText('venu', ['venus'], true)).toBe(false);
    expect(matchesShortText('runing', ['running'], true)).toBe(false);
    expect(matchesShortText(' Running. ', ['running'], true)).toBe(true);
    expect(matchesShortText('eleve', ['élève'], true)).toBe(false);
    expect(matchesShortText('Élève', ['élève'], true)).toBe(true);
    expect(matchesShortText('venu', ['venus'])).toBe(true); // lenient mode tolerates one typo
  });
});

describe('parseNumber', () => {
  it.each([
    ['3,5', 3.5],
    ['3.5', 3.5],
    ['1 200', 1200],
    ['1 200', 1200],
    ['-2', -2],
    ['3/4', 0.75],
  ])('parses %s', (input, expected) => {
    expect(parseNumber(input)).toBeCloseTo(expected);
  });
  it.each(['', 'abc', '1/0', '3,5,2', '--1'])('rejects %s', (input) => {
    expect(parseNumber(input)).toBeNull();
  });
});

describe('gradeQuestion', () => {
  it('grades single choice', () => {
    expect(gradeQuestion(single, { kind: 'single_choice', index: 1 })).toEqual({ correct: true, score: 1 });
    expect(gradeQuestion(single, { kind: 'single_choice', index: 0 })).toEqual({ correct: false, score: 0 });
    expect(gradeQuestion(single, { kind: 'single_choice', index: null }).correct).toBe(false);
  });
  it('gives partial credit for multiple choice', () => {
    expect(gradeQuestion(multi, { kind: 'multiple_choice', indices: [0, 2] })).toEqual({ correct: true, score: 1 });
    expect(gradeQuestion(multi, { kind: 'multiple_choice', indices: [0] })).toEqual({ correct: false, score: 0.5 });
    expect(gradeQuestion(multi, { kind: 'multiple_choice', indices: [0, 1] })).toEqual({ correct: false, score: 0 });
    expect(gradeQuestion(multi, { kind: 'multiple_choice', indices: [0, 1, 2, 3] })).toEqual({ correct: false, score: 0 });
  });
  it('grades true/false, text and numeric', () => {
    expect(gradeQuestion(tf, { kind: 'true_false', value: false }).correct).toBe(true);
    expect(gradeQuestion(tf, { kind: 'true_false', value: true }).correct).toBe(false);
    expect(gradeQuestion(text, { kind: 'short_text', text: 'la photosynthese' }).correct).toBe(false);
    expect(gradeQuestion(text, { kind: 'short_text', text: 'PHOTOSYNTHÈSE' }).correct).toBe(true);
    expect(gradeQuestion(num, { kind: 'numeric', text: '3,5' }).correct).toBe(true);
    expect(gradeQuestion(num, { kind: 'numeric', text: '7/2' }).correct).toBe(true);
    expect(gradeQuestion(num, { kind: 'numeric', text: '3,6' }).correct).toBe(false);
    expect(gradeQuestion(numTol, { kind: 'numeric', text: '9,8' }).correct).toBe(true);
    expect(gradeQuestion(numTol, { kind: 'numeric', text: '9,9' }).correct).toBe(false);
  });
  it('never credits a response of the wrong kind', () => {
    expect(gradeQuestion(single, { kind: 'true_false', value: true }).score).toBe(0);
    expect(gradeQuestion(num, { kind: 'short_text', text: '3,5' }).score).toBe(0);
  });
});

describe('responses', () => {
  it('builds empty responses and detects answers', () => {
    for (const question of [single, multi, tf, text, num]) {
      const r = emptyResponse(question);
      expect(r.kind).toBe(question.type);
      expect(isAnswered(r)).toBe(false);
    }
    expect(isAnswered({ kind: 'short_text', text: ' a ' })).toBe(true);
  });
});

describe('computeQuizResult', () => {
  it('sums scores and treats missing responses as wrong', () => {
    const result = computeQuizResult([single, multi, tf, text], {
      s: { kind: 'single_choice', index: 1 },
      m: { kind: 'multiple_choice', indices: [2] },
      t: { kind: 'true_false', value: false },
    });
    expect(result.score).toBe(2.5);
    expect(result.maxScore).toBe(4);
    expect(result.percent).toBe(63);
    expect(result.outcomes.map((o) => o.correct)).toEqual([true, false, true, false]);
  });
  it('handles an empty quiz', () => {
    expect(computeQuizResult([], {}).percent).toBe(0);
  });
  it('weights questions by points (mock exams) and ignores invalid weights', () => {
    const responses = { s: { kind: 'single_choice' as const, index: 1 }, t: { kind: 'true_false' as const, value: true } };
    const result = computeQuizResult([single, tf], responses, { s: 6, t: 2 });
    expect(result.score).toBe(6);
    expect(result.maxScore).toBe(8);
    expect(result.percent).toBe(75);
    expect(gradeOutOf20(result.percent)).toBe(15);
    expect(computeQuizResult([single, tf], responses, { s: -1, t: Number.NaN }).maxScore).toBe(2);
  });
});

describe('smartOrder', () => {
  it('puts missed questions first, then unseen, then mastered', () => {
    const qs = [single, multi, tf, text];
    const history = buildHistory([
      { completedAt: '2026-01-01', outcomes: [{ questionId: 's', correct: true, score: 1 }, { questionId: 'm', correct: false, score: 0 }] },
      { completedAt: '2026-01-02', outcomes: [{ questionId: 't', correct: false, score: 0 }, { questionId: 't', correct: true, score: 1 }] },
    ]);
    expect(history.m).toEqual({ attempts: 1, wrong: 1, lastWrongAt: '2026-01-01' });
    // m: 100% wrong > t: 50% wrong > x unseen > s mastered
    expect(smartOrder(qs, history).map((x) => x.id)).toEqual(['m', 't', 'x', 's']);
    expect(smartOrder(qs, history, 2).map((x) => x.id)).toEqual(['m', 't']);
  });
});

describe('gradeOutOf20', () => {
  it('converts percentages', () => {
    expect(gradeOutOf20(100)).toBe(20);
    expect(gradeOutOf20(63)).toBe(12.6);
    expect(gradeOutOf20(-5)).toBe(0);
  });
});
