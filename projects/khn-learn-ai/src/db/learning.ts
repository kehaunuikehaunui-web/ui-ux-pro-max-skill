import { toDayKey } from '@/domain/dates';
import type { BadgeId, LearnerStats } from '@/domain/gamification';
import type { QuestionOutcome } from '@/domain/quiz';
import { newId } from '@/lib/ids';

import type { DB, Progress, QuizAttempt, QuizMode, XpReason } from './types';
import { nowIso, parseJson } from './util';

type ProgressRow = {
  learner_id: string;
  course_id: string;
  completed_lessons: string;
  last_lesson_id: string | null;
  best_quiz_percent: number | null;
  completed_at: string | null;
  updated_at: string;
};
const mapProgress = (r: ProgressRow): Progress => ({
  learnerId: r.learner_id,
  courseId: r.course_id,
  completedLessons: parseJson<string[]>(r.completed_lessons, []),
  lastLessonId: r.last_lesson_id,
  bestQuizPercent: r.best_quiz_percent,
  completedAt: r.completed_at,
  updatedAt: r.updated_at,
});

export async function getProgress(db: DB, learnerId: string, courseId: string): Promise<Progress | null> {
  const r = await db.getFirstAsync<ProgressRow>('SELECT * FROM course_progress WHERE learner_id = ? AND course_id = ?', learnerId, courseId);
  return r ? mapProgress(r) : null;
}

async function writeProgress(db: DB, p: Progress): Promise<void> {
  await db.runAsync(
    `INSERT INTO course_progress (learner_id, course_id, completed_lessons, last_lesson_id, best_quiz_percent, completed_at, updated_at, dirty)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(learner_id, course_id) DO UPDATE SET completed_lessons = excluded.completed_lessons,
       last_lesson_id = excluded.last_lesson_id, best_quiz_percent = excluded.best_quiz_percent,
       completed_at = excluded.completed_at, updated_at = excluded.updated_at, dirty = 1`,
    p.learnerId, p.courseId, JSON.stringify(p.completedLessons), p.lastLessonId, p.bestQuizPercent, p.completedAt, p.updatedAt,
  );
}

/** Marks a lesson as read. Returns whether it was new and whether the course is now complete. */
export async function completeLesson(
  db: DB,
  learnerId: string,
  courseId: string,
  lessonId: string,
  lessonIds: string[],
): Promise<{ newlyCompleted: boolean; courseCompleted: boolean }> {
  const now = nowIso();
  const current = (await getProgress(db, learnerId, courseId)) ?? {
    learnerId,
    courseId,
    completedLessons: [],
    lastLessonId: null,
    bestQuizPercent: null,
    completedAt: null,
    updatedAt: now,
  };
  const newlyCompleted = !current.completedLessons.includes(lessonId);
  const completed = newlyCompleted ? [...current.completedLessons, lessonId] : current.completedLessons;
  const allDone = lessonIds.length > 0 && lessonIds.every((id) => completed.includes(id));
  const courseCompleted = allDone && !current.completedAt;
  await writeProgress(db, {
    ...current,
    completedLessons: completed,
    lastLessonId: lessonId,
    completedAt: current.completedAt ?? (allDone ? now : null),
    updatedAt: now,
  });
  return { newlyCompleted, courseCompleted };
}

export async function touchLesson(db: DB, learnerId: string, courseId: string, lessonId: string): Promise<void> {
  const current = await getProgress(db, learnerId, courseId);
  const now = nowIso();
  await writeProgress(db, {
    learnerId,
    courseId,
    completedLessons: current?.completedLessons ?? [],
    lastLessonId: lessonId,
    bestQuizPercent: current?.bestQuizPercent ?? null,
    completedAt: current?.completedAt ?? null,
    updatedAt: now,
  });
}

export async function recordAttempt(
  db: DB,
  a: { learnerId: string; courseId: string | null; mode: QuizMode; title: string | null; score: number; maxScore: number; percent: number; outcomes: QuestionOutcome[]; durationSeconds: number },
): Promise<QuizAttempt> {
  const attempt: QuizAttempt = { ...a, id: newId(), completedAt: nowIso() };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO quiz_attempts (id, learner_id, course_id, mode, title, score, max_score, percent, outcomes, duration_seconds, completed_at, dirty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      attempt.id, a.learnerId, a.courseId, a.mode, a.title, a.score, a.maxScore, a.percent, JSON.stringify(a.outcomes),
      Math.round(a.durationSeconds), attempt.completedAt,
    );
    if (a.courseId && (a.mode === 'course' || a.mode === 'smart' || a.mode === 'lesson')) {
      const current = await getProgress(db, a.learnerId, a.courseId);
      await writeProgress(db, {
        learnerId: a.learnerId,
        courseId: a.courseId,
        completedLessons: current?.completedLessons ?? [],
        lastLessonId: current?.lastLessonId ?? null,
        bestQuizPercent: Math.max(current?.bestQuizPercent ?? 0, a.percent),
        completedAt: current?.completedAt ?? null,
        updatedAt: attempt.completedAt,
      });
    }
  });
  return attempt;
}

type AttemptRow = {
  id: string;
  learner_id: string;
  course_id: string | null;
  mode: string;
  title: string | null;
  score: number;
  max_score: number;
  percent: number;
  outcomes: string;
  duration_seconds: number;
  completed_at: string;
};
const mapAttempt = (r: AttemptRow): QuizAttempt => ({
  id: r.id,
  learnerId: r.learner_id,
  courseId: r.course_id,
  mode: r.mode as QuizMode,
  title: r.title,
  score: r.score,
  maxScore: r.max_score,
  percent: r.percent,
  outcomes: parseJson<QuestionOutcome[]>(r.outcomes, []),
  durationSeconds: r.duration_seconds,
  completedAt: r.completed_at,
});

export async function listAttempts(db: DB, learnerId: string, opts: { courseId?: string; mode?: QuizMode; limit?: number } = {}): Promise<QuizAttempt[]> {
  const where = ['learner_id = ?'];
  const params: Array<string | number> = [learnerId];
  if (opts.courseId) {
    where.push('course_id = ?');
    params.push(opts.courseId);
  }
  if (opts.mode) {
    where.push('mode = ?');
    params.push(opts.mode);
  }
  const rows = await db.getAllAsync<AttemptRow>(
    `SELECT * FROM quiz_attempts WHERE ${where.join(' AND ')} ORDER BY completed_at DESC LIMIT ?`,
    ...params,
    opts.limit ?? 50,
  );
  return rows.map(mapAttempt);
}

export async function addXp(db: DB, learnerId: string, amount: number, reason: XpReason, refId: string | null = null): Promise<number> {
  const value = Math.max(0, Math.min(200, Math.round(amount)));
  if (value === 0) return 0;
  const now = new Date();
  await db.runAsync(
    'INSERT INTO xp_events (id, learner_id, amount, reason, ref_id, day, created_at, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
    newId(), learnerId, value, reason, refId, toDayKey(now), now.toISOString(),
  );
  return value;
}

export async function xpToday(db: DB, learnerId: string, reason?: XpReason): Promise<number> {
  const day = toDayKey(new Date());
  const row = reason
    ? await db.getFirstAsync<{ n: number | null }>('SELECT SUM(amount) AS n FROM xp_events WHERE learner_id = ? AND day = ? AND reason = ?', learnerId, day, reason)
    : await db.getFirstAsync<{ n: number | null }>('SELECT SUM(amount) AS n FROM xp_events WHERE learner_id = ? AND day = ?', learnerId, day);
  return row?.n ?? 0;
}

export async function hasXpEvent(db: DB, learnerId: string, reason: XpReason, refId: string, day?: string): Promise<boolean> {
  const row = day
    ? await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM xp_events WHERE learner_id = ? AND reason = ? AND ref_id = ? AND day = ?', learnerId, reason, refId, day)
    : await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM xp_events WHERE learner_id = ? AND reason = ? AND ref_id = ?', learnerId, reason, refId);
  return (row?.n ?? 0) > 0;
}

/** XP already earned today for one activity (a quiz re-taken the same day only earns the improvement). */
export async function xpEarnedToday(db: DB, learnerId: string, reason: XpReason, refId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number | null }>(
    'SELECT SUM(amount) AS n FROM xp_events WHERE learner_id = ? AND reason = ? AND ref_id = ? AND day = ?',
    learnerId, reason, refId, toDayKey(new Date()),
  );
  return row?.n ?? 0;
}

export type XpOverview = { total: number; today: number; byDay: Record<string, number>; activityDays: string[] };

export async function getXpOverview(db: DB, learnerId: string): Promise<XpOverview> {
  const rows = await db.getAllAsync<{ day: string; n: number }>(
    'SELECT day, SUM(amount) AS n FROM xp_events WHERE learner_id = ? GROUP BY day ORDER BY day',
    learnerId,
  );
  const byDay: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    byDay[r.day] = r.n;
    total += r.n;
  }
  const today = byDay[toDayKey(new Date())] ?? 0;
  return { total, today, byDay, activityDays: rows.filter((r) => r.n > 0).map((r) => r.day) };
}

export async function listBadges(db: DB, learnerId: string): Promise<Array<{ badgeId: BadgeId; earnedAt: string }>> {
  const rows = await db.getAllAsync<{ badge_id: string; earned_at: string }>(
    'SELECT badge_id, earned_at FROM learner_badges WHERE learner_id = ? ORDER BY earned_at',
    learnerId,
  );
  return rows.map((r) => ({ badgeId: r.badge_id as BadgeId, earnedAt: r.earned_at }));
}

export async function awardBadges(db: DB, learnerId: string, ids: BadgeId[]): Promise<void> {
  const now = nowIso();
  for (const id of ids) {
    await db.runAsync('INSERT OR IGNORE INTO learner_badges (learner_id, badge_id, earned_at, dirty) VALUES (?, ?, ?, 1)', learnerId, id, now);
  }
}

/** Aggregates used by badge rules. `bestStreak` is computed by the caller from activity days. */
export async function getLearnerCounters(db: DB, learnerId: string): Promise<Omit<LearnerStats, 'bestStreak' | 'totalXp'>> {
  const lessons = await db.getFirstAsync<{ n: number | null }>(
    `SELECT SUM(json_array_length(completed_lessons)) AS n FROM course_progress WHERE learner_id = ?`,
    learnerId,
  );
  const quizzes = await db.getFirstAsync<{ n: number; perfect: number | null }>(
    `SELECT COUNT(*) AS n, SUM(CASE WHEN percent = 100 THEN 1 ELSE 0 END) AS perfect FROM quiz_attempts WHERE learner_id = ?`,
    learnerId,
  );
  const flash = await db.getFirstAsync<{ n: number | null }>(
    `SELECT SUM(review_count) AS n FROM flashcards WHERE learner_id = ?`,
    learnerId,
  );
  const courses = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM course_progress WHERE learner_id = ? AND completed_at IS NOT NULL',
    learnerId,
  );
  const subjects = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(DISTINCT c.subject_id) AS n FROM course_progress p JOIN courses c ON c.id = p.course_id
     WHERE p.learner_id = ? AND json_array_length(p.completed_lessons) > 0`,
    learnerId,
  );
  return {
    lessonsCompleted: lessons?.n ?? 0,
    quizzesCompleted: quizzes?.n ?? 0,
    perfectQuizzes: quizzes?.perfect ?? 0,
    flashcardsReviewed: flash?.n ?? 0,
    coursesCompleted: courses?.n ?? 0,
    distinctSubjects: subjects?.n ?? 0,
  };
}

/** Mean score over all quiz/exam attempts (null when none). */
export async function averageQuizPercent(db: DB, learnerId: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ avg: number | null }>('SELECT AVG(percent) AS avg FROM quiz_attempts WHERE learner_id = ?', learnerId);
  return row?.avg === null || row?.avg === undefined ? null : Math.round(row.avg);
}

export async function addUsageSeconds(db: DB, learnerId: string, seconds: number): Promise<void> {
  if (seconds <= 0) return;
  await db.runAsync(
    `INSERT INTO daily_usage (learner_id, day, seconds) VALUES (?, ?, ?)
     ON CONFLICT(learner_id, day) DO UPDATE SET seconds = seconds + excluded.seconds`,
    learnerId, toDayKey(new Date()), Math.round(seconds),
  );
}

export async function usageSecondsToday(db: DB, learnerId: string): Promise<number> {
  const row = await db.getFirstAsync<{ seconds: number }>('SELECT seconds FROM daily_usage WHERE learner_id = ? AND day = ?', learnerId, toDayKey(new Date()));
  return row?.seconds ?? 0;
}
