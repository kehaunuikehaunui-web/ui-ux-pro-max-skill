import type { Course, Lesson, Question } from '@shared/contracts';

import type { CourseDetail, CourseSummary, CourseWithProgress, DB, Subject } from './types';
import { bool, int, nowIso, parseJson } from './util';

type CourseRow = {
  id: string;
  subject_id: string;
  title: string;
  summary: string;
  level: string;
  age_min: number;
  age_max: number;
  locale: string;
  duration_minutes: number;
  source: string;
  tags: string;
  owner_learner_id: string | null;
  version: number;
  updated_at: string;
  lesson_count: number;
  question_count: number;
  downloaded: number;
  bundled: number;
};

function mapCourse(r: CourseRow): CourseSummary {
  return {
    id: r.id,
    subjectId: r.subject_id as CourseSummary['subjectId'],
    title: r.title,
    summary: r.summary,
    level: r.level as CourseSummary['level'],
    ageMin: r.age_min,
    ageMax: r.age_max,
    locale: r.locale as CourseSummary['locale'],
    durationMinutes: r.duration_minutes,
    source: r.source as CourseSummary['source'],
    tags: parseJson<string[]>(r.tags, []),
    ownerLearnerId: r.owner_learner_id,
    version: r.version,
    updatedAt: r.updated_at,
    lessonCount: r.lesson_count,
    questionCount: r.question_count,
    downloaded: bool(r.downloaded),
    bundled: bool(r.bundled),
  };
}

type LessonRow = { id: string; course_id: string; position: number; title: string; content: string; key_points: string; duration_minutes: number };
const mapLesson = (r: LessonRow): Lesson => ({
  id: r.id,
  position: r.position,
  title: r.title,
  content: r.content,
  keyPoints: parseJson<string[]>(r.key_points, []),
  durationMinutes: r.duration_minutes,
});

type QuestionRow = {
  id: string;
  course_id: string;
  lesson_id: string | null;
  position: number;
  type: string;
  prompt: string;
  choices: string;
  answer: string;
  explanation: string;
  difficulty: number;
};
const mapQuestion = (r: QuestionRow): Question =>
  ({
    id: r.id,
    lessonId: r.lesson_id,
    position: r.position,
    type: r.type,
    prompt: r.prompt,
    choices: parseJson<string[]>(r.choices, []),
    answer: parseJson(r.answer, { kind: r.type }),
    explanation: r.explanation,
    difficulty: r.difficulty,
  }) as Question;

// ------------------------------------------------------------------ subjects
export async function upsertSubjects(db: DB, subjects: Subject[]): Promise<void> {
  for (const s of subjects) {
    await db.runAsync(
      `INSERT INTO subjects (id, position, icon, tone, name_fr, name_en) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET position = excluded.position, icon = excluded.icon, tone = excluded.tone,
         name_fr = excluded.name_fr, name_en = excluded.name_en`,
      s.id, s.position, s.icon, s.tone, s.nameFr, s.nameEn,
    );
  }
}

export async function listSubjects(db: DB): Promise<Subject[]> {
  const rows = await db.getAllAsync<{ id: string; position: number; icon: string; tone: string; name_fr: string; name_en: string }>(
    'SELECT * FROM subjects ORDER BY position',
  );
  return rows.map((r) => ({ id: r.id, position: r.position, icon: r.icon, tone: r.tone as Subject['tone'], nameFr: r.name_fr, nameEn: r.name_en }));
}

// ------------------------------------------------------------------ courses
/** Stores a full course (content available offline). Replaces previous content. */
export async function saveCourse(db: DB, course: Course, opts: { bundled?: boolean; version?: number } = {}): Promise<void> {
  const updatedAt = course.updatedAt ?? nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO courses (id, subject_id, title, summary, level, age_min, age_max, locale, duration_minutes, source, tags,
         owner_learner_id, version, updated_at, lesson_count, question_count, downloaded, bundled, downloaded_at, content_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET subject_id = excluded.subject_id, title = excluded.title, summary = excluded.summary,
         level = excluded.level, age_min = excluded.age_min, age_max = excluded.age_max, locale = excluded.locale,
         duration_minutes = excluded.duration_minutes, source = excluded.source, tags = excluded.tags,
         owner_learner_id = excluded.owner_learner_id, version = excluded.version, updated_at = excluded.updated_at,
         lesson_count = excluded.lesson_count, question_count = excluded.question_count, downloaded = 1,
         bundled = MAX(courses.bundled, excluded.bundled), downloaded_at = excluded.downloaded_at,
         content_updated_at = excluded.content_updated_at`,
      course.id, course.subjectId, course.title, course.summary, course.level, course.ageMin, course.ageMax, course.locale,
      course.durationMinutes, course.source, JSON.stringify(course.tags), course.ownerLearnerId ?? null, opts.version ?? 1,
      updatedAt, course.lessons.length, course.questions.length, int(!!opts.bundled), nowIso(), updatedAt,
    );
    await db.runAsync('DELETE FROM lessons WHERE course_id = ?', course.id);
    await db.runAsync('DELETE FROM questions WHERE course_id = ?', course.id);
    for (const l of course.lessons) {
      await db.runAsync(
        'INSERT INTO lessons (id, course_id, position, title, content, key_points, duration_minutes) VALUES (?, ?, ?, ?, ?, ?, ?)',
        l.id, course.id, l.position, l.title, l.content, JSON.stringify(l.keyPoints), l.durationMinutes,
      );
    }
    for (const q of course.questions) {
      await db.runAsync(
        `INSERT INTO questions (id, course_id, lesson_id, position, type, prompt, choices, answer, explanation, difficulty)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        q.id, course.id, q.lessonId ?? null, q.position, q.type, q.prompt, JSON.stringify(q.choices), JSON.stringify(q.answer),
        q.explanation, q.difficulty,
      );
    }
  });
}

/** Catalogue entries known from the server (content not downloaded yet). */
export async function upsertCatalogue(db: DB, courses: Array<Omit<CourseSummary, 'downloaded' | 'bundled'>>): Promise<void> {
  for (const c of courses) {
    await db.runAsync(
      `INSERT INTO courses (id, subject_id, title, summary, level, age_min, age_max, locale, duration_minutes, source, tags,
         owner_learner_id, version, updated_at, lesson_count, question_count, downloaded, bundled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, summary = excluded.summary, level = excluded.level,
         age_min = excluded.age_min, age_max = excluded.age_max, duration_minutes = excluded.duration_minutes,
         tags = excluded.tags, lesson_count = excluded.lesson_count, question_count = excluded.question_count,
         version = excluded.version, updated_at = excluded.updated_at`,
      c.id, c.subjectId, c.title, c.summary, c.level, c.ageMin, c.ageMax, c.locale, c.durationMinutes, c.source,
      JSON.stringify(c.tags), c.ownerLearnerId ?? null, c.version, c.updatedAt, c.lessonCount, c.questionCount,
    );
  }
}

/** Removes catalogue entries the server no longer publishes (never bundled or downloaded ones). */
export async function pruneCatalogue(db: DB, keepIds: string[]): Promise<void> {
  const placeholders = keepIds.map(() => '?').join(',') || "''";
  await db.runAsync(
    `DELETE FROM courses WHERE downloaded = 0 AND bundled = 0 AND source = 'official' AND id NOT IN (${placeholders})`,
    ...keepIds,
  );
}

export type CourseFilter = { subjectId?: string | null; search?: string; learnerId: string; onlyDownloaded?: boolean; ownerLearnerId?: string };

export async function listCourses(db: DB, f: CourseFilter): Promise<CourseWithProgress[]> {
  const where: string[] = ["(c.source = 'official' OR c.owner_learner_id = ?)"];
  const params: (string | number)[] = [f.learnerId, f.learnerId];
  if (f.subjectId) {
    where.push('c.subject_id = ?');
    params.push(f.subjectId);
  }
  if (f.onlyDownloaded) where.push('c.downloaded = 1');
  if (f.search?.trim()) {
    where.push('(c.title LIKE ? OR c.summary LIKE ? OR c.tags LIKE ?)');
    const like = `%${f.search.trim()}%`;
    params.push(like, like, like);
  }
  const rows = await db.getAllAsync<CourseRow & { completed_lessons: string | null; best_quiz_percent: number | null; completed_at: string | null; progress_updated_at: string | null }>(
    `SELECT c.*, p.completed_lessons, p.best_quiz_percent, p.completed_at, p.updated_at AS progress_updated_at
     FROM courses c LEFT JOIN course_progress p ON p.course_id = c.id AND p.learner_id = ?
     WHERE ${where.join(' AND ')}
     ORDER BY c.source = 'official' DESC, c.subject_id, c.title`,
    ...params,
  );
  return rows.map((r) => ({
    ...mapCourse(r),
    completedLessons: parseJson<string[]>(r.completed_lessons, []).length,
    bestQuizPercent: r.best_quiz_percent,
    completedAt: r.completed_at,
    lastActivity: r.progress_updated_at,
  }));
}

export async function getCourse(db: DB, id: string): Promise<CourseDetail | null> {
  const row = await db.getFirstAsync<CourseRow>('SELECT * FROM courses WHERE id = ?', id);
  if (!row) return null;
  const lessons = await db.getAllAsync<LessonRow>('SELECT * FROM lessons WHERE course_id = ? ORDER BY position', id);
  return { ...mapCourse(row), lessons: lessons.map(mapLesson) } as CourseDetail;
}

export async function getLesson(db: DB, id: string): Promise<(Lesson & { courseId: string }) | null> {
  const row = await db.getFirstAsync<LessonRow>('SELECT * FROM lessons WHERE id = ?', id);
  return row ? { ...mapLesson(row), courseId: row.course_id } : null;
}

export async function getQuestions(db: DB, courseId: string, lessonId?: string | null): Promise<Question[]> {
  const rows = lessonId
    ? await db.getAllAsync<QuestionRow>('SELECT * FROM questions WHERE course_id = ? AND lesson_id = ? ORDER BY position', courseId, lessonId)
    : await db.getAllAsync<QuestionRow>('SELECT * FROM questions WHERE course_id = ? ORDER BY position', courseId);
  return rows.map(mapQuestion);
}

export async function removeDownload(db: DB, courseId: string): Promise<void> {
  const row = await db.getFirstAsync<{ bundled: number; source: string }>('SELECT bundled, source FROM courses WHERE id = ?', courseId);
  if (!row || bool(row.bundled)) return;
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM lessons WHERE course_id = ?', courseId);
    await db.runAsync('DELETE FROM questions WHERE course_id = ?', courseId);
    if (row.source === 'official') await db.runAsync('UPDATE courses SET downloaded = 0, downloaded_at = NULL WHERE id = ?', courseId);
    else await db.runAsync('DELETE FROM courses WHERE id = ?', courseId);
  });
}

/** Downloaded courses whose server copy is newer than the content stored on the device. */
export async function listStaleDownloads(db: DB): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM courses WHERE downloaded = 1 AND source = 'official' AND (content_updated_at IS NULL OR content_updated_at < updated_at)",
  );
  return rows.map((r) => r.id);
}

/** Content timestamp of the copy stored on the device (null if not downloaded). */
export async function contentUpdatedAt(db: DB, courseId: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ content_updated_at: string | null; downloaded: number }>(
    'SELECT content_updated_at, downloaded FROM courses WHERE id = ?',
    courseId,
  );
  return row && bool(row.downloaded) ? row.content_updated_at : null;
}

export async function countDownloaded(db: DB): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM courses WHERE downloaded = 1');
  return row?.n ?? 0;
}
