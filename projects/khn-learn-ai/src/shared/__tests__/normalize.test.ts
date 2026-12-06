import { AiRequestSchema, QuestionSchema, type AiQuestion } from '@shared/contracts';
import { expectedAnswerLabel, normalizeAiQuestion, normalizeAiQuestions } from '@shared/normalize';

const ai = (over: Partial<AiQuestion>): AiQuestion => ({
  type: 'single_choice',
  prompt: '  Quelle est   la capitale de la France ? ',
  choices: ['Lyon', 'Paris', 'Marseille'],
  correct_indices: [1],
  correct_bool: null,
  accepted_answers: [],
  strict_spelling: false,
  numeric_value: null,
  tolerance: null,
  explanation: 'Paris est la capitale.',
  difficulty: 1,
  lesson_index: null,
  ...over,
});

const opts = { id: '11111111-1111-4111-8111-111111111111', position: 0 };

describe('normalizeAiQuestion', () => {
  it('normalizes a single-choice question', () => {
    const q = normalizeAiQuestion(ai({}), opts);
    expect(q).not.toBeNull();
    expect(q!.prompt).toBe('Quelle est la capitale de la France ?');
    expect(q!.answer).toEqual({ kind: 'single_choice', index: 1 });
    expect(QuestionSchema.safeParse(q).success).toBe(true);
  });

  it('drops inconsistent questions', () => {
    expect(normalizeAiQuestion(ai({ correct_indices: [5] }), opts)).toBeNull(); // out of range
    expect(normalizeAiQuestion(ai({ correct_indices: [0, 1] }), opts)).toBeNull(); // 2 answers for single
    expect(normalizeAiQuestion(ai({ choices: ['Seul'] , correct_indices: [0] }), opts)).toBeNull(); // <2 choices
    expect(normalizeAiQuestion(ai({ type: 'true_false', choices: [], correct_bool: null }), opts)).toBeNull();
    expect(normalizeAiQuestion(ai({ type: 'short_text', choices: [], accepted_answers: ['  '] }), opts)).toBeNull();
    expect(normalizeAiQuestion(ai({ type: 'numeric', choices: [], numeric_value: null }), opts)).toBeNull();
  });

  it('handles every question type', () => {
    const multi = normalizeAiQuestion(ai({ type: 'multiple_choice', correct_indices: [2, 0, 2] }), opts);
    expect(multi!.answer).toEqual({ kind: 'multiple_choice', indices: [0, 2] });
    const tf = normalizeAiQuestion(ai({ type: 'true_false', choices: [], correct_bool: true }), opts);
    expect(tf!.answer).toEqual({ kind: 'true_false', value: true });
    const st = normalizeAiQuestion(ai({ type: 'short_text', choices: [], accepted_answers: [' Paris ', ''] }), opts);
    expect(st!.answer).toEqual({ kind: 'short_text', accepted: ['Paris'] });
    const strict = normalizeAiQuestion(ai({ type: 'short_text', choices: [], accepted_answers: ['venus'], strict_spelling: true }), opts);
    expect(strict!.answer).toEqual({ kind: 'short_text', accepted: ['venus'], strict: true });
    const num = normalizeAiQuestion(ai({ type: 'numeric', choices: [], numeric_value: 2.5, tolerance: -1 }), opts);
    expect(num!.answer).toEqual({ kind: 'numeric', value: 2.5 });
    const numTol = normalizeAiQuestion(ai({ type: 'numeric', choices: [], numeric_value: 2.5, tolerance: 0.1 }), opts);
    expect(numTol!.answer).toEqual({ kind: 'numeric', value: 2.5, tolerance: 0.1 });
  });

  it('clamps difficulty', () => {
    expect(normalizeAiQuestion(ai({ difficulty: 9 }), opts)!.difficulty).toBe(3);
    expect(normalizeAiQuestion(ai({ difficulty: 0 }), opts)!.difficulty).toBe(2); // 0 → default 2
  });

  it('assigns sequential positions only to kept questions', () => {
    let n = 0;
    const out = normalizeAiQuestions(
      [ai({}), ai({ correct_indices: [9] }), ai({ type: 'true_false', choices: [], correct_bool: false })],
      () => `00000000-0000-4000-8000-00000000000${n++}`,
    );
    expect(out.map((q) => q.position)).toEqual([0, 1]);
  });

  it('labels expected answers', () => {
    const q = normalizeAiQuestion(ai({ type: 'numeric', choices: [], numeric_value: 3.5 }), opts)!;
    expect(expectedAnswerLabel(q)).toBe('3,5');
    const multi = normalizeAiQuestion(ai({ type: 'multiple_choice', correct_indices: [0, 2] }), opts)!;
    expect(expectedAnswerLabel(multi)).toBe('Lyon ; Marseille');
  });
});

describe('AiRequestSchema', () => {
  const learnerId = '22222222-2222-4222-8222-222222222222';
  it('accepts a valid chat request and rejects unknown actions', () => {
    expect(
      AiRequestSchema.safeParse({ action: 'chat', learnerId, assistantId: 'math', message: 'Explique Pythagore', attachments: [], context: {} })
        .success,
    ).toBe(true);
    expect(AiRequestSchema.safeParse({ action: 'hack', learnerId }).success).toBe(false);
  });
  it('rejects oversized messages and bad ids', () => {
    expect(
      AiRequestSchema.safeParse({ action: 'chat', learnerId, assistantId: 'math', message: 'x'.repeat(8001), attachments: [], context: {} })
        .success,
    ).toBe(false);
    expect(
      AiRequestSchema.safeParse({ action: 'chat', learnerId: 'nope', assistantId: 'math', message: 'hi', attachments: [], context: {} })
        .success,
    ).toBe(false);
  });
});
