/**
 * Deterministic clean-up of model outputs before they reach the app or the
 * database: lengths are clamped to the database CHECK constraints, invalid
 * questions are dropped, and the final course is validated by the shared schema.
 */
import {
  type AiQuestion,
  type Course,
  type CourseDraft,
  type CourseOutline,
  CourseSchema,
  type LessonDraft,
  type QuizOutput,
  type ReviewOutput,
  type SchoolLevel,
  type SubjectId,
} from '@shared/contracts.ts';
import { normalizeAiQuestion, normalizeAiQuestions } from '@shared/normalize.ts';

import { GatewayError } from './errors.ts';
import type { Locale } from './types.ts';

export function clampText(s: string, max: number): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function clampInt(n: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function cleanList(items: string[], maxItems: number, maxLength: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const v = clampText(oneLine(item), maxLength);
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeOutline(
  o: CourseOutline,
  opts: { lessonCount?: number; subjectId?: SubjectId | null; level?: SchoolLevel; fallbackTitle?: string } = {},
): CourseOutline {
  const ageMin = clampInt(o.age_min, 3, 99, 10);
  const ageMax = Math.max(ageMin, clampInt(o.age_max, 3, 120, 99));
  let title = clampText(oneLine(o.title), 140);
  if (title.length < 3) title = clampText(oneLine(`Cours : ${opts.fallbackTitle ?? ''}`), 140);
  const lessons = o.lessons.slice(0, opts.lessonCount ?? 6).map((l, i) => ({
    title: clampText(oneLine(l.title), 160) || `Leçon ${i + 1}`,
    objective: clampText(oneLine(l.objective), 300),
    outline: cleanList(l.outline, 8, 300),
  }));
  return {
    title,
    summary: clampText(o.summary, 600),
    subject_id: opts.subjectId ?? o.subject_id,
    level: opts.level ?? o.level,
    age_min: ageMin,
    age_max: ageMax,
    tags: cleanList(o.tags.map((t) => t.toLowerCase()), 12, 40),
    lessons,
  };
}

export function assertOutline(o: CourseOutline): void {
  if (o.lessons.length < 1 || o.lessons.length > 6) throw new GatewayError('invalid_request', 'outline_lessons_out_of_range');
}

export function sanitizeLessonDraft(d: LessonDraft, fallbackTitle: string): LessonDraft {
  const content = d.content_markdown.trim();
  if (content.length < 20) throw new GatewayError('invalid_output', 'lesson_too_short');
  return {
    title: clampText(oneLine(d.title), 160) || clampText(fallbackTitle, 160) || 'Leçon',
    content_markdown: clampText(content, 60_000),
    key_points: cleanList(d.key_points, 12, 500),
    duration_minutes: clampInt(d.duration_minutes, 1, 240, 10),
  };
}

/** Keeps only questions that convert into valid app questions; fixes out-of-range lesson indexes. */
export function filterQuizQuestions(questions: AiQuestion[], lessonCount: number, max: number): AiQuestion[] {
  const out: AiQuestion[] = [];
  for (const q of questions) {
    const lessonIndex = q.lesson_index !== null && q.lesson_index >= 0 && q.lesson_index < lessonCount ? q.lesson_index : null;
    const fixed: AiQuestion = { ...q, lesson_index: lessonIndex };
    if (!normalizeAiQuestion(fixed, { id: 'check', position: 0 })) continue;
    out.push(fixed);
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizeReview(r: ReviewOutput, lessonCount: number, questionCount: number): ReviewOutput {
  const corrected = new Map<number, string>();
  for (const c of r.corrected_lessons) {
    const content = c.content_markdown.trim();
    if (c.lesson_index >= 0 && c.lesson_index < lessonCount && content.length >= 20) {
      corrected.set(c.lesson_index, clampText(content, 60_000));
    }
  }
  const removed = [...new Set(r.removed_question_indices.filter((i) => i >= 0 && i < questionCount))].sort((a, b) => a - b);
  return {
    approved: r.approved,
    age_appropriate: r.age_appropriate,
    factual_issues: r.factual_issues.slice(0, 20).map((f) => ({
      location: clampText(f.location, 200),
      problem: clampText(f.problem, 600),
      fix: clampText(f.fix, 600),
    })),
    pedagogy_notes: cleanList(r.pedagogy_notes, 5, 400),
    corrected_lessons: [...corrected.entries()].map(([lesson_index, content_markdown]) => ({ lesson_index, content_markdown })),
    removed_question_indices: removed,
  };
}

/** Builds the final course from reviewed parts (review corrections applied, rejected questions removed). */
export function assembleCourse(input: {
  outline: CourseOutline;
  draft: CourseDraft;
  quiz: QuizOutput;
  review: ReviewOutput;
  learnerId: string;
  locale: Locale;
  makeId: () => string;
  nowIso: string;
}): Course {
  const { draft, quiz, review, makeId } = input;
  const outline = sanitizeOutline(input.outline);
  if (draft.lessons.length !== input.outline.lessons.length || draft.lessons.length === 0) {
    throw new GatewayError('invalid_request', 'draft_does_not_match_outline');
  }
  const corrections = new Map(review.corrected_lessons.map((c) => [c.lesson_index, c.content_markdown]));
  const lessons = draft.lessons.map((l, i) => {
    const content = (corrections.get(i) ?? l.content_markdown).trim();
    return {
      id: makeId(),
      position: i,
      title: clampText(oneLine(l.title), 160) || outline.lessons[i]?.title || `Leçon ${i + 1}`,
      content: clampText(content, 60_000),
      keyPoints: cleanList(l.key_points, 12, 500),
      durationMinutes: clampInt(l.duration_minutes, 1, 240, 10),
    };
  });
  const removed = new Set(review.removed_question_indices);
  const kept = quiz.questions.filter((_, i) => !removed.has(i));
  const questions = normalizeAiQuestions(kept.slice(0, 100), makeId, (index) =>
    index !== null && index >= 0 && index < lessons.length ? (lessons[index]?.id ?? null) : null,
  );
  const duration = lessons.reduce((sum, l) => sum + l.durationMinutes, 0);
  const course = {
    id: makeId(),
    subjectId: outline.subject_id,
    title: outline.title,
    summary: outline.summary || outline.title,
    level: outline.level,
    ageMin: outline.age_min,
    ageMax: outline.age_max,
    locale: input.locale,
    durationMinutes: clampInt(duration, 1, 600, 20),
    source: 'ai' as const,
    tags: outline.tags,
    lessons,
    questions,
    ownerLearnerId: input.learnerId,
    updatedAt: input.nowIso,
  };
  const parsed = CourseSchema.safeParse(course);
  if (!parsed.success) {
    throw new GatewayError('invalid_request', 'course_invalid', { details: parsed.error.issues.slice(0, 5).map((i) => i.message) });
  }
  return parsed.data;
}

/** Scales exam points so that the total is exactly 20 (half-point precision, last item absorbs rounding). */
export function scalePoints(points: number[]): number[] {
  if (points.length === 0) return [];
  const safe = points.map((p) => (Number.isFinite(p) && p > 0 ? p : 1));
  const total = safe.reduce((a, b) => a + b, 0);
  const scaled = safe.map((p) => Math.max(0.5, Math.round(((p / total) * 20) * 2) / 2));
  const diff = 20 - scaled.reduce((a, b) => a + b, 0);
  const last = scaled.length - 1;
  scaled[last] = Math.max(0.5, (scaled[last] ?? 0) + diff);
  // If the last item could not absorb a negative difference, take it from the largest items.
  let excess = scaled.reduce((a, b) => a + b, 0) - 20;
  while (excess > 0.001) {
    const i = scaled.indexOf(Math.max(...scaled));
    const take = Math.min(excess, (scaled[i] ?? 0.5) - 0.5);
    if (take <= 0) break;
    scaled[i] = (scaled[i] ?? 0) - take;
    excess -= take;
  }
  return scaled;
}
