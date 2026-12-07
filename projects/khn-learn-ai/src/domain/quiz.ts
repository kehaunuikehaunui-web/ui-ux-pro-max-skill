import type { Question } from '@shared/contracts';

/** What the learner answered, per question type. */
export type QuizResponse =
  | { kind: 'single_choice'; index: number | null }
  | { kind: 'multiple_choice'; indices: number[] }
  | { kind: 'true_false'; value: boolean | null }
  | { kind: 'short_text'; text: string }
  | { kind: 'numeric'; text: string };

export type GradeResult = {
  correct: boolean;
  /** 0..1 — partial credit only for multiple choice. */
  score: number;
};

export function emptyResponse(q: Pick<Question, 'type'>): QuizResponse {
  switch (q.type) {
    case 'single_choice':
      return { kind: 'single_choice', index: null };
    case 'multiple_choice':
      return { kind: 'multiple_choice', indices: [] };
    case 'true_false':
      return { kind: 'true_false', value: null };
    case 'short_text':
      return { kind: 'short_text', text: '' };
    case 'numeric':
      return { kind: 'numeric', text: '' };
  }
}

export function isAnswered(r: QuizResponse): boolean {
  switch (r.kind) {
    case 'single_choice':
      return r.index !== null;
    case 'multiple_choice':
      return r.indices.length > 0;
    case 'true_false':
      return r.value !== null;
    case 'short_text':
    case 'numeric':
      return r.text.trim().length > 0;
  }
}

/** Lowercase, strip accents/punctuation, collapse spaces. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`´]/g, "'")
    .replace(/[.,;:!?¡¿"«»()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** Typo tolerance grows with answer length; short answers must be exact. */
export function allowedTypos(expectedLength: number): number {
  if (expectedLength < 5) return 0;
  if (expectedLength <= 8) return 1;
  return 2;
}

/** Strict comparison for spelling exercises: keeps accents, no typo tolerance. */
export function normalizeStrict(input: string): string {
  return input
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’'`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?;:]+$/, '')
    .trim();
}

export function matchesShortText(answer: string, accepted: string[], strict = false): boolean {
  if (strict) {
    const given = normalizeStrict(answer);
    return given.length > 0 && accepted.some((candidate) => normalizeStrict(candidate) === given);
  }
  const given = normalizeText(answer);
  if (!given) return false;
  return accepted.some((candidate) => {
    const expected = normalizeText(candidate);
    if (!expected) return false;
    if (given === expected) return true;
    // Numbers inside answers must match exactly (no typo tolerance on digits).
    if (/\d/.test(expected) || /\d/.test(given)) return false;
    return levenshtein(given, expected) <= allowedTypos(expected.length);
  });
}

/** Parses "3,5", "3.5", "1 200", "-2", "3/4". Returns null when not a number. */
export function parseNumber(input: string): number | null {
  const s = input.replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const fraction = /^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(s);
  if (fraction) {
    const den = Number(fraction[2]);
    if (den === 0) return null;
    return Number(fraction[1]) / den;
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export function gradeQuestion(q: Question, r: QuizResponse): GradeResult {
  const a = q.answer;
  switch (a.kind) {
    case 'single_choice': {
      const ok = r.kind === 'single_choice' && r.index === a.index;
      return { correct: ok, score: ok ? 1 : 0 };
    }
    case 'multiple_choice': {
      if (r.kind !== 'multiple_choice') return { correct: false, score: 0 };
      const expected = new Set(a.indices);
      const given = new Set(r.indices);
      let truePositives = 0;
      let falsePositives = 0;
      given.forEach((i) => (expected.has(i) ? truePositives++ : falsePositives++));
      const exact = truePositives === expected.size && falsePositives === 0;
      const partial = Math.max(0, (truePositives - falsePositives) / expected.size);
      return { correct: exact, score: exact ? 1 : Math.round(partial * 100) / 100 };
    }
    case 'true_false': {
      const ok = r.kind === 'true_false' && r.value === a.value;
      return { correct: ok, score: ok ? 1 : 0 };
    }
    case 'short_text': {
      const ok = r.kind === 'short_text' && matchesShortText(r.text, a.accepted, a.strict === true);
      return { correct: ok, score: ok ? 1 : 0 };
    }
    case 'numeric': {
      if (r.kind !== 'numeric') return { correct: false, score: 0 };
      const value = parseNumber(r.text);
      if (value === null) return { correct: false, score: 0 };
      const tolerance = a.tolerance ?? 1e-9;
      const ok = Math.abs(value - a.value) <= tolerance;
      return { correct: ok, score: ok ? 1 : 0 };
    }
  }
}

export type QuestionOutcome = { questionId: string; correct: boolean; score: number };

export type QuizResult = {
  score: number;
  maxScore: number;
  percent: number;
  outcomes: QuestionOutcome[];
};

/**
 * Score of a quiz. With `weights` (points per question id, mock exams), the
 * score and the maximum are in points; otherwise every question counts 1.
 */
export function computeQuizResult(
  questions: Question[],
  responses: Record<string, QuizResponse | undefined>,
  weights?: Record<string, number>,
): QuizResult {
  const weightOf = (id: string) => {
    const w = weights?.[id];
    return w !== undefined && Number.isFinite(w) && w > 0 ? w : 1;
  };
  const outcomes = questions.map((q) => {
    const r = responses[q.id] ?? emptyResponse(q);
    const g = gradeQuestion(q, r);
    return { questionId: q.id, correct: g.correct, score: g.score };
  });
  const score = Math.round(outcomes.reduce((s, o) => s + o.score * weightOf(o.questionId), 0) * 100) / 100;
  const maxScore = Math.round(questions.reduce((s, q) => s + weightOf(q.id), 0) * 100) / 100;
  const percent = maxScore === 0 ? 0 : Math.round((score / maxScore) * 100);
  return { score, maxScore, percent, outcomes };
}

export type QuestionHistory = Record<string, { attempts: number; wrong: number; lastWrongAt: string | null }>;

/** Aggregates per-question history from previous attempts' outcomes. */
export function buildHistory(
  attempts: Array<{ completedAt: string; outcomes: QuestionOutcome[] }>,
): QuestionHistory {
  const history: QuestionHistory = {};
  for (const attempt of attempts) {
    for (const o of attempt.outcomes) {
      const h = (history[o.questionId] ??= { attempts: 0, wrong: 0, lastWrongAt: null });
      h.attempts += 1;
      if (!o.correct) {
        h.wrong += 1;
        if (!h.lastWrongAt || attempt.completedAt > h.lastWrongAt) h.lastWrongAt = attempt.completedAt;
      }
    }
  }
  return history;
}

/**
 * "Smart quiz": previously-missed questions first (most error-prone first),
 * then never-seen ones, then mastered ones. Stable for equal priorities.
 */
export function smartOrder(questions: Question[], history: QuestionHistory, limit?: number): Question[] {
  const priority = (q: Question): number => {
    const h = history[q.id];
    if (!h) return 1; // unseen
    if (h.wrong > 0) return 2 + h.wrong / h.attempts; // struggled (2..3)
    return 0; // mastered
  };
  const ranked = questions
    .map((q, i) => ({ q, i, p: priority(q) }))
    .sort((x, y) => (y.p !== x.p ? y.p - x.p : x.i - y.i))
    .map((x) => x.q);
  return typeof limit === 'number' ? ranked.slice(0, limit) : ranked;
}

/** Converts a percentage to a French-style grade out of 20 (one decimal). */
export function gradeOutOf20(percent: number): number {
  return Math.round((Math.max(0, Math.min(100, percent)) / 5) * 10) / 10;
}
