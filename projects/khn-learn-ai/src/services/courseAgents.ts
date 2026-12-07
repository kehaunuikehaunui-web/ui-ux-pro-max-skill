/**
 * Course creation by collaborating agents, orchestrated by the app:
 *   1. AI CREATOR plans the course (outline),
 *   2. the subject's expert writes each lesson (in parallel),
 *   3. AI EXAM writes the quiz,
 *   4. AI TEACHER reviews quality and safety (signed verdict),
 *   5. the gateway saves the reviewed course (refused without a valid signature).
 * Each step is a separate gateway call so progress is visible and every call
 * stays well under the Edge Function time limit.
 */
import type { AiRequestOf, AiResponseMap, Course, CourseOutline, JsonAction, LessonDraft, ReviewOutput, SchoolLevel, SubjectId } from '@shared/contracts';

import { AppError } from './errors';

export type StepStatus = 'pending' | 'running' | 'done' | 'error';

export type PipelineState = {
  plan: StepStatus;
  /** One entry per lesson of the outline (empty until the plan exists). */
  lessons: StepStatus[];
  quiz: StepStatus;
  review: StepStatus;
  save: StepStatus;
  outline: CourseOutline | null;
};

export const initialPipeline: PipelineState = { plan: 'pending', lessons: [], quiz: 'pending', review: 'pending', save: 'pending', outline: null };

export type CourseRequest = {
  learnerId: string;
  topic: string;
  subjectId: SubjectId | null;
  level: SchoolLevel;
  lessonCount: number;
};

type Caller = <A extends JsonAction>(body: Omit<AiRequestOf<A>, 'locale'>, opts?: { signal?: AbortSignal }) => Promise<AiResponseMap[A]>;

/** Errors worth one automatic retry (the model or the network had a hiccup). */
const TRANSIENT = new Set(['invalid_output', 'ai_busy', 'ai_unavailable', 'network', 'timeout']);

export function isTransient(error: unknown): boolean {
  return error instanceof AppError && TRANSIENT.has(error.code);
}

async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (signal?.aborted || !isTransient(error)) throw error;
    return fn();
  }
}

/** Runs `fn` over `items` with at most `limit` calls in flight, keeping the order of results. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function questionCountFor(lessonCount: number): number {
  return Math.max(3, Math.min(15, lessonCount * 2 + 2));
}

/** Parallel lesson writers: a few at a time to stay friendly with rate limits. */
const WRITER_CONCURRENCY = 3;

export type CourseResult = { course: Course; review: ReviewOutput };

export async function createCourseWithAgents(
  input: CourseRequest,
  deps: { call: Caller; onProgress: (state: PipelineState) => void; signal?: AbortSignal },
): Promise<CourseResult> {
  const { call, signal } = deps;
  let state: PipelineState = { ...initialPipeline };
  const update = (patch: Partial<PipelineState>) => {
    state = { ...state, ...patch };
    deps.onProgress(state);
  };
  const setLesson = (index: number, status: StepStatus) => {
    const lessons = state.lessons.slice();
    lessons[index] = status;
    update({ lessons });
  };
  const base = { learnerId: input.learnerId };

  // 1. Plan
  update({ plan: 'running' });
  let outline: CourseOutline;
  try {
    ({ outline } = await withRetry(
      () => call<'course.plan'>({ action: 'course.plan', ...base, topic: input.topic, subjectId: input.subjectId, level: input.level, lessonCount: input.lessonCount }, { signal }),
      signal,
    ));
  } catch (error) {
    update({ plan: 'error' });
    throw error;
  }
  update({ plan: 'done', outline, lessons: outline.lessons.map(() => 'pending') });

  // 2. Lessons (parallel writers)
  const lessons: LessonDraft[] = await mapLimit(outline.lessons, WRITER_CONCURRENCY, async (_lesson, lessonIndex) => {
    setLesson(lessonIndex, 'running');
    try {
      const { lesson } = await withRetry(() => call<'course.write'>({ action: 'course.write', ...base, outline, lessonIndex }, { signal }), signal);
      setLesson(lessonIndex, 'done');
      return lesson;
    } catch (error) {
      setLesson(lessonIndex, 'error');
      throw error;
    }
  });
  const draft = { lessons };

  // 3. Quiz
  update({ quiz: 'running' });
  let quiz: AiResponseMap['course.quiz']['quiz'];
  try {
    ({ quiz } = await withRetry(
      () => call<'course.quiz'>({ action: 'course.quiz', ...base, outline, draft, questionCount: questionCountFor(outline.lessons.length) }, { signal }),
      signal,
    ));
  } catch (error) {
    update({ quiz: 'error' });
    throw error;
  }
  update({ quiz: 'done' });

  // 4. Review (quality + safety). A rejected course is never saved.
  update({ review: 'running' });
  let review: ReviewOutput;
  let reviewToken: string;
  try {
    ({ review, reviewToken } = await withRetry(() => call<'course.review'>({ action: 'course.review', ...base, outline, draft, quiz }, { signal }), signal));
  } catch (error) {
    update({ review: 'error' });
    throw error;
  }
  if (!review.approved || !review.age_appropriate) {
    update({ review: 'error' });
    throw new AppError('course_rejected', 'review_rejected', { review });
  }
  update({ review: 'done' });

  // 5. Save (signed by the reviewer step)
  update({ save: 'running' });
  try {
    const { course } = await call<'course.save'>({ action: 'course.save', ...base, outline, draft, quiz, review, reviewToken }, { signal });
    update({ save: 'done' });
    return { course, review };
  } catch (error) {
    update({ save: 'error' });
    throw error;
  }
}
