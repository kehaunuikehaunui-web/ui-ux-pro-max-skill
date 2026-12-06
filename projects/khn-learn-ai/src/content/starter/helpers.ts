import type { Course, Lesson, Question } from '@shared/contracts';

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** Deterministic UUIDs: identical in the app bundle and in supabase/seed.sql. */
export const courseId = (n: number) => `5c${pad(n, 6)}-0000-4000-8000-000000000000`;
export const lessonId = (n: number, l: number) => `5c${pad(n, 6)}-0001-4000-8000-${pad(l, 12)}`;
export const questionId = (n: number, q: number) => `5c${pad(n, 6)}-0002-4000-8000-${pad(q, 12)}`;

export const STARTER_UPDATED_AT = '2026-12-01T00:00:00.000Z';

type LessonInput = Omit<Lesson, 'id' | 'position'>;
type QuestionInput = Omit<Question, 'id' | 'position' | 'lessonId'> & { lesson?: number };
type CourseMeta = Omit<Course, 'id' | 'lessons' | 'questions' | 'source' | 'locale' | 'durationMinutes' | 'updatedAt' | 'ownerLearnerId'>;

export function buildCourse(n: number, meta: CourseMeta, lessons: LessonInput[], questions: QuestionInput[]): Course {
  return {
    id: courseId(n),
    ...meta,
    locale: 'fr',
    source: 'official',
    ownerLearnerId: null,
    updatedAt: STARTER_UPDATED_AT,
    durationMinutes: lessons.reduce((s, l) => s + l.durationMinutes, 0) + Math.ceil(questions.length * 0.75),
    lessons: lessons.map((l, i) => ({ ...l, id: lessonId(n, i + 1), position: i })),
    questions: questions.map(({ lesson, ...q }, i) => ({
      ...q,
      id: questionId(n, i + 1),
      position: i,
      lessonId: lesson ? lessonId(n, lesson) : null,
    })) as Question[],
  };
}
