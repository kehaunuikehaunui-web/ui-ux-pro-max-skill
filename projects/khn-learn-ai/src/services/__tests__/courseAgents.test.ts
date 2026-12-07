import type { Course, CourseOutline, LessonDraft, QuizOutput, ReviewOutput } from '@shared/contracts';

import { createCourseWithAgents, mapLimit, questionCountFor, type PipelineState } from '../courseAgents';
import { AppError } from '../errors';

const outline: CourseOutline = {
  title: 'Les fractions',
  summary: 'Comprendre les fractions',
  subject_id: 'maths',
  level: 'college',
  age_min: 11,
  age_max: 14,
  tags: [],
  lessons: [
    { title: 'Définition', objective: 'o', outline: ['a'] },
    { title: 'Comparer', objective: 'o', outline: ['b'] },
    { title: 'Additionner', objective: 'o', outline: ['c'] },
  ],
};
const lesson = (title: string): LessonDraft => ({ title, content_markdown: `# ${title}`, key_points: ['k'], duration_minutes: 10 });
const quiz: QuizOutput = { questions: [] };
const approved: ReviewOutput = {
  approved: true,
  age_appropriate: true,
  factual_issues: [],
  pedagogy_notes: ['Clair'],
  corrected_lessons: [],
  removed_question_indices: [],
};
const course = { id: 'course-1', title: 'Les fractions' } as Course;

type Call = { action: string; lessonIndex?: number; reviewToken?: string; questionCount?: number };

function fakeCaller(overrides: Partial<Record<string, (body: Call, attempt: number) => unknown>> = {}) {
  const calls: Call[] = [];
  const attempts = new Map<string, number>();
  const call = jest.fn(async (body: Call) => {
    calls.push(body);
    const key = `${body.action}:${body.lessonIndex ?? ''}`;
    const attempt = (attempts.get(key) ?? 0) + 1;
    attempts.set(key, attempt);
    const override = overrides[body.action];
    if (override) {
      const value = override(body, attempt);
      if (value instanceof Error) throw value;
      if (value !== undefined) return value;
    }
    switch (body.action) {
      case 'course.plan':
        return { outline };
      case 'course.write':
        return { lesson: lesson(outline.lessons[body.lessonIndex ?? 0].title) };
      case 'course.quiz':
        return { quiz };
      case 'course.review':
        return { review: approved, reviewToken: 'signed-token-123' };
      case 'course.save':
        return { course };
    }
    throw new Error(`unexpected ${body.action}`);
  });
  return { call, calls };
}

const input = { learnerId: '00000000-0000-4000-8000-000000000001', topic: 'les fractions', subjectId: null, level: 'college' as const, lessonCount: 3 };

describe('createCourseWithAgents', () => {
  it('runs plan → parallel writers → quiz → review → signed save', async () => {
    const { call, calls } = fakeCaller();
    const states: PipelineState[] = [];
    const result = await createCourseWithAgents(input, { call: call as never, onProgress: (s) => states.push(s) });

    expect(result.course.id).toBe('course-1');
    expect(calls.map((c) => c.action)).toEqual(['course.plan', 'course.write', 'course.write', 'course.write', 'course.quiz', 'course.review', 'course.save']);
    expect(calls.filter((c) => c.action === 'course.write').map((c) => c.lessonIndex).sort()).toEqual([0, 1, 2]);
    expect(calls.find((c) => c.action === 'course.quiz')?.questionCount).toBe(8);
    expect(calls.at(-1)?.reviewToken).toBe('signed-token-123');
    const last = states.at(-1)!;
    expect(last).toMatchObject({ plan: 'done', quiz: 'done', review: 'done', save: 'done', lessons: ['done', 'done', 'done'] });
  });

  it('retries a transient failure once', async () => {
    const { call } = fakeCaller({ 'course.write': (b, attempt) => (b.lessonIndex === 1 && attempt === 1 ? new AppError('invalid_output') : undefined) });
    await expect(createCourseWithAgents(input, { call: call as never, onProgress: () => undefined })).resolves.toBeDefined();
  });

  it('does not retry a safety block and marks the step as failed', async () => {
    const { call, calls } = fakeCaller({ 'course.plan': () => new AppError('blocked') });
    const states: PipelineState[] = [];
    await expect(createCourseWithAgents(input, { call: call as never, onProgress: (s) => states.push(s) })).rejects.toMatchObject({ code: 'blocked' });
    expect(calls).toHaveLength(1);
    expect(states.at(-1)?.plan).toBe('error');
  });

  it('never saves a course rejected by the reviewer', async () => {
    const { call, calls } = fakeCaller({ 'course.review': () => ({ review: { ...approved, age_appropriate: false }, reviewToken: 'signed-token-123' }) });
    await expect(createCourseWithAgents(input, { call: call as never, onProgress: () => undefined })).rejects.toMatchObject({ code: 'course_rejected' });
    expect(calls.some((c) => c.action === 'course.save')).toBe(false);
  });

  it('stops when a writer fails twice', async () => {
    const { call, calls } = fakeCaller({ 'course.write': (b) => (b.lessonIndex === 2 ? new AppError('ai_busy') : undefined) });
    const states: PipelineState[] = [];
    await expect(createCourseWithAgents(input, { call: call as never, onProgress: (s) => states.push(s) })).rejects.toMatchObject({ code: 'ai_busy' });
    expect(calls.filter((c) => c.action === 'course.write' && c.lessonIndex === 2)).toHaveLength(2);
    expect(calls.some((c) => c.action === 'course.quiz')).toBe(false);
    expect(states.at(-1)?.lessons[2]).toBe('error');
  });
});

describe('helpers', () => {
  it('mapLimit keeps order and never exceeds the limit', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 3, 2, 4], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, n));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 30, 20, 40]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('questionCountFor stays within the gateway bounds', () => {
    expect(questionCountFor(2)).toBe(6);
    expect(questionCountFor(6)).toBe(14);
    expect(questionCountFor(1)).toBe(4);
    expect(questionCountFor(20)).toBe(15);
  });
});
