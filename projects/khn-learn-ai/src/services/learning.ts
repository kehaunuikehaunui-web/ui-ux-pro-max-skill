import type { Course, Question } from '@shared/contracts';

import { getDb } from '@/db/client';
import { listCourses, saveCourse } from '@/db/content';
import {
  addXp,
  averageQuizPercent,
  awardBadges,
  completeLesson,
  getLearnerCounters,
  getXpOverview,
  hasXpEvent,
  listBadges,
  recordAttempt,
  xpEarnedToday,
  xpToday,
} from '@/db/learning';
import { countDueCards, reviewFlashcard } from '@/db/revision';
import type { CourseWithProgress, Flashcard, Learner, QuizAttempt, QuizMode } from '@/db/types';
import { ageFromBirthYear, courseFitsAge } from '@/domain/age';
import { lastSevenDays, toDayKey } from '@/domain/dates';
import {
  computeStreak,
  flashcardXpAllowance,
  levelFromXp,
  newBadges,
  XP_RULES,
  xpForExam,
  xpForQuiz,
  type BadgeId,
  type LevelInfo,
  type StreakInfo,
} from '@/domain/gamification';
import { computeQuizResult, type QuizResponse, type QuizResult } from '@/domain/quiz';
import type { SrsGrade } from '@/domain/srs';
import { invalidateLearning, queryClient } from '@/lib/query';

import { scheduleSync } from './sync';

export type Reward = { xp: number; badges: BadgeId[]; goalReached: boolean };

/** Daily-goal bonus, badges, refresh and sync after any learning activity. */
async function afterActivity(learner: Learner, xp: number): Promise<Reward> {
  const db = getDb();
  const today = toDayKey(new Date());
  let goalReached = false;
  const todayXp = await xpToday(db, learner.id);
  if (todayXp >= learner.dailyGoalXp && !(await hasXpEvent(db, learner.id, 'daily_goal', today, today))) {
    await addXp(db, learner.id, XP_RULES.dailyGoalBonus, 'daily_goal', today);
    goalReached = true;
  }
  const overview = await getXpOverview(db, learner.id);
  const streak = computeStreak(overview.activityDays, today);
  const counters = await getLearnerCounters(db, learner.id);
  const earned = (await listBadges(db, learner.id)).map((b) => b.badgeId);
  const badges = newBadges({ ...counters, bestStreak: streak.best, totalXp: overview.total }, earned);
  if (badges.length) await awardBadges(db, learner.id, badges);
  invalidateLearning(learner.id);
  scheduleSync();
  return { xp: xp + (goalReached ? XP_RULES.dailyGoalBonus : 0), badges, goalReached };
}

export async function finishLesson(
  learner: Learner,
  course: { id: string; lessons: Array<{ id: string }> },
  lessonId: string,
): Promise<Reward & { courseCompleted: boolean }> {
  const db = getDb();
  const { newlyCompleted, courseCompleted } = await completeLesson(db, learner.id, course.id, lessonId, course.lessons.map((l) => l.id));
  let xp = 0;
  if (newlyCompleted) xp += await addXp(db, learner.id, XP_RULES.lessonCompleted, 'lesson', lessonId);
  if (courseCompleted) xp += await addXp(db, learner.id, XP_RULES.courseCompleted, 'course', course.id);
  return { ...(await afterActivity(learner, xp)), courseCompleted };
}

export type QuizSubmission = {
  courseId: string | null;
  lessonId?: string | null;
  mode: QuizMode;
  title: string | null;
  questions: Question[];
  responses: Record<string, QuizResponse | undefined>;
  durationSeconds: number;
  /** Points per question id (mock exams). */
  weights?: Record<string, number>;
};

export async function finishQuiz(learner: Learner, s: QuizSubmission): Promise<{ result: QuizResult; attempt: QuizAttempt; reward: Reward }> {
  const db = getDb();
  const result = computeQuizResult(s.questions, s.responses, s.weights);
  const attempt = await recordAttempt(db, {
    learnerId: learner.id,
    courseId: s.courseId,
    mode: s.mode,
    title: s.title,
    score: result.score,
    maxScore: result.maxScore,
    percent: result.percent,
    outcomes: result.outcomes,
    durationSeconds: s.durationSeconds,
  });
  const reason = s.mode === 'exam' ? 'exam' : 'quiz';
  const target = s.mode === 'exam' ? xpForExam(result.percent) : xpForQuiz(result.percent);
  const ref = s.mode === 'exam' ? attempt.id : `${s.courseId ?? 'free'}:${s.lessonId ?? s.mode}`;
  const already = s.mode === 'exam' ? 0 : await xpEarnedToday(db, learner.id, reason, ref);
  const xp = await addXp(db, learner.id, Math.max(0, target - already), reason, ref);
  return { result, attempt, reward: await afterActivity(learner, xp) };
}

/** Stores a course created by the AI agents on the device (offline access) and rewards the learner. */
export async function storeAiCourse(learner: Learner, course: Course): Promise<Reward> {
  const db = getDb();
  await saveCourse(db, course);
  const xp = await addXp(db, learner.id, XP_RULES.aiCourseCreated, 'ai_course', course.id);
  void queryClient.invalidateQueries({ queryKey: ['courses'] });
  return afterActivity(learner, xp);
}

export async function reviewCardWithReward(learner: Learner, card: Flashcard, grade: SrsGrade): Promise<{ card: Flashcard; xp: number }> {
  const db = getDb();
  const updated = await reviewFlashcard(db, card, grade);
  const allowance = flashcardXpAllowance(await xpToday(db, learner.id, 'flashcards'));
  const xp = await addXp(db, learner.id, Math.min(XP_RULES.flashcardReview, allowance), 'flashcards', null);
  return { card: updated, xp };
}

/** Called once at the end of a review session (badges, daily goal, sync). */
export async function finishReviewSession(learner: Learner, xp: number): Promise<Reward> {
  return afterActivity(learner, xp);
}

export type Dashboard = {
  totalXp: number;
  todayXp: number;
  level: LevelInfo;
  streak: StreakInfo;
  dueCards: number;
  week: Array<{ day: string; xp: number }>;
  resume: CourseWithProgress | null;
  recommended: CourseWithProgress[];
  inProgress: CourseWithProgress[];
};

export type ProfileStats = {
  totalXp: number;
  level: LevelInfo;
  streak: StreakInfo;
  lessonsCompleted: number;
  quizzesCompleted: number;
  coursesCompleted: number;
  averagePercent: number | null;
  badges: Array<{ badgeId: BadgeId; earnedAt: string }>;
};

export async function loadProfileStats(learnerId: string): Promise<ProfileStats> {
  const db = getDb();
  const overview = await getXpOverview(db, learnerId);
  const counters = await getLearnerCounters(db, learnerId);
  return {
    totalXp: overview.total,
    level: levelFromXp(overview.total),
    streak: computeStreak(overview.activityDays, toDayKey(new Date())),
    lessonsCompleted: counters.lessonsCompleted,
    quizzesCompleted: counters.quizzesCompleted,
    coursesCompleted: counters.coursesCompleted,
    averagePercent: await averageQuizPercent(db, learnerId),
    badges: await listBadges(db, learnerId),
  };
}

export async function loadDashboard(learner: Learner): Promise<Dashboard> {
  const db = getDb();
  const today = toDayKey(new Date());
  const overview = await getXpOverview(db, learner.id);
  const courses = await listCourses(db, { learnerId: learner.id });
  const age = learner.birthYear > 0 ? ageFromBirthYear(learner.birthYear) : null;
  const started = courses
    .filter((c) => c.lastActivity && !c.completedAt)
    .sort((a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? ''));
  const preferred = new Set(learner.subjects);
  const recommended = courses
    .filter((c) => !c.lastActivity && courseFitsAge(c, age))
    .sort((a, b) => Number(preferred.has(b.subjectId)) - Number(preferred.has(a.subjectId)) || Number(b.level === learner.level) - Number(a.level === learner.level))
    .slice(0, 6);
  return {
    totalXp: overview.total,
    todayXp: overview.today,
    level: levelFromXp(overview.total),
    streak: computeStreak(overview.activityDays, today),
    dueCards: await countDueCards(db, learner.id),
    week: lastSevenDays(today).map((day) => ({ day, xp: overview.byDay[day] ?? 0 })),
    resume: started[0] ?? null,
    recommended,
    inProgress: started,
  };
}
