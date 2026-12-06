/**
 * Converts the flat question shape produced by the AI (structured outputs) into
 * the strict `Question` content type, dropping anything inconsistent. Shared by
 * the Edge Function (course.save, exam) and the app (quiz.generate).
 */
import { type AiQuestion, type Question, QuestionSchema } from './contracts.ts';

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export function normalizeAiQuestion(
  q: AiQuestion,
  opts: { id: string; position: number; lessonId?: string | null },
): Question | null {
  const prompt = clean(q.prompt);
  const explanation = q.explanation.trim();
  const difficulty = Math.min(3, Math.max(1, Math.round(q.difficulty || 2)));
  const choices = q.choices.map(clean).filter((c) => c.length > 0);
  let candidate: unknown;

  switch (q.type) {
    case 'single_choice': {
      const index = q.correct_indices[0];
      if (q.correct_indices.length !== 1 || index === undefined) return null;
      candidate = { type: q.type, choices, answer: { kind: 'single_choice', index } };
      break;
    }
    case 'multiple_choice': {
      const indices = [...new Set(q.correct_indices)].sort((a, b) => a - b);
      if (indices.length === 0) return null;
      candidate = { type: q.type, choices, answer: { kind: 'multiple_choice', indices } };
      break;
    }
    case 'true_false': {
      if (q.correct_bool === null) return null;
      candidate = { type: q.type, choices: [], answer: { kind: 'true_false', value: q.correct_bool } };
      break;
    }
    case 'short_text': {
      const accepted = q.accepted_answers.map(clean).filter((a) => a.length > 0);
      if (accepted.length === 0) return null;
      candidate = {
        type: q.type,
        choices: [],
        answer: { kind: 'short_text', accepted, ...(q.strict_spelling ? { strict: true } : {}) },
      };
      break;
    }
    case 'numeric': {
      if (q.numeric_value === null || !Number.isFinite(q.numeric_value)) return null;
      const tolerance =
        q.tolerance !== null && Number.isFinite(q.tolerance) && q.tolerance >= 0
          ? q.tolerance
          : undefined;
      candidate = {
        type: q.type,
        choices: [],
        answer: { kind: 'numeric', value: q.numeric_value, ...(tolerance !== undefined ? { tolerance } : {}) },
      };
      break;
    }
    default:
      return null;
  }

  const parsed = QuestionSchema.safeParse({
    ...(candidate as object),
    id: opts.id,
    lessonId: opts.lessonId ?? null,
    position: opts.position,
    prompt,
    explanation,
    difficulty,
  });
  return parsed.success ? parsed.data : null;
}

export function normalizeAiQuestions(
  questions: AiQuestion[],
  makeId: () => string,
  lessonIdForIndex?: (lessonIndex: number | null) => string | null,
): Question[] {
  const out: Question[] = [];
  for (const q of questions) {
    const normalized = normalizeAiQuestion(q, {
      id: makeId(),
      position: out.length,
      lessonId: lessonIdForIndex ? lessonIdForIndex(q.lesson_index) : null,
    });
    if (normalized) out.push(normalized);
  }
  return out;
}

/** Human-readable expected answer (used in corrections and AI prompts). */
export function expectedAnswerLabel(q: Pick<Question, 'answer' | 'choices'>, trueLabel = 'Vrai', falseLabel = 'Faux'): string {
  const a = q.answer;
  switch (a.kind) {
    case 'single_choice':
      return q.choices[a.index] ?? '';
    case 'multiple_choice':
      return a.indices.map((i) => q.choices[i]).filter(Boolean).join(' ; ');
    case 'true_false':
      return a.value ? trueLabel : falseLabel;
    case 'short_text':
      return a.accepted[0] ?? '';
    case 'numeric':
      return String(a.value).replace('.', ',');
  }
}
