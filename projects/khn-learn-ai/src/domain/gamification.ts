import { addDays, diffDays } from './dates';

export const XP_RULES = {
  lessonCompleted: 20,
  quizMax: 50,
  perfectQuizBonus: 10,
  flashcardReview: 2,
  flashcardDailyCap: 50,
  examMax: 100,
  dailyGoalBonus: 15,
  courseCompleted: 30,
  /** Once per AI-created course (creation is already limited by the daily AI quotas). */
  aiCourseCreated: 10,
} as const;

export const DAILY_GOAL_OPTIONS = {
  light: 20,
  regular: 40,
  serious: 80,
  intense: 120,
} as const;
export type DailyGoalKey = keyof typeof DAILY_GOAL_OPTIONS;

export function xpForQuiz(percent: number): number {
  const p = Math.max(0, Math.min(100, percent));
  return Math.round((p / 100) * XP_RULES.quizMax) + (p === 100 ? XP_RULES.perfectQuizBonus : 0);
}

export function xpForExam(percent: number): number {
  const p = Math.max(0, Math.min(100, percent));
  return Math.round((p / 100) * XP_RULES.examMax);
}

/** XP still allowed today for flashcard reviews (anti-farming cap). */
export function flashcardXpAllowance(xpFromFlashcardsToday: number): number {
  return Math.max(0, XP_RULES.flashcardDailyCap - xpFromFlashcardsToday);
}

/** Level n starts at 50·n·(n−1) XP: 1→0, 2→100, 3→300, 4→600, 5→1000… */
export function xpThreshold(level: number): number {
  return 50 * level * (level - 1);
}

export type LevelInfo = {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progress: number; // 0..1
};

export function levelFromXp(totalXp: number): LevelInfo {
  const xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (xpThreshold(level + 1) <= xp) level++;
  const start = xpThreshold(level);
  const end = xpThreshold(level + 1);
  return {
    level,
    xpIntoLevel: xp - start,
    xpForNextLevel: end - xp,
    progress: (xp - start) / (end - start),
  };
}

export type StreakInfo = { current: number; best: number; activeToday: boolean };

/**
 * Streak over local day keys. The current streak survives until the end of
 * the day after the last activity (an inactive "today" doesn't break it yet).
 */
export function computeStreak(activityDays: Iterable<string>, today: string): StreakInfo {
  const days = [...new Set(activityDays)].sort();
  if (days.length === 0) return { current: 0, best: 0, activeToday: false };

  let best = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = diffDays(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }

  const set = new Set(days);
  const activeToday = set.has(today);
  let cursor = activeToday ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { current, best: Math.max(best, current), activeToday };
}

export const BADGE_IDS = [
  'first_lesson',
  'first_quiz',
  'perfect_quiz',
  'streak_3',
  'streak_7',
  'streak_30',
  'xp_1000',
  'flashcards_50',
  'course_completed',
  'explorer',
] as const;
export type BadgeId = (typeof BADGE_IDS)[number];

export type LearnerStats = {
  lessonsCompleted: number;
  quizzesCompleted: number;
  perfectQuizzes: number;
  bestStreak: number;
  totalXp: number;
  flashcardsReviewed: number;
  coursesCompleted: number;
  distinctSubjects: number;
};

const BADGE_RULES: Record<BadgeId, (s: LearnerStats) => boolean> = {
  first_lesson: (s) => s.lessonsCompleted >= 1,
  first_quiz: (s) => s.quizzesCompleted >= 1,
  perfect_quiz: (s) => s.perfectQuizzes >= 1,
  streak_3: (s) => s.bestStreak >= 3,
  streak_7: (s) => s.bestStreak >= 7,
  streak_30: (s) => s.bestStreak >= 30,
  xp_1000: (s) => s.totalXp >= 1000,
  flashcards_50: (s) => s.flashcardsReviewed >= 50,
  course_completed: (s) => s.coursesCompleted >= 1,
  explorer: (s) => s.distinctSubjects >= 3,
};

export function earnedBadges(stats: LearnerStats): BadgeId[] {
  return BADGE_IDS.filter((id) => BADGE_RULES[id](stats));
}

/** Badges earned by `stats` that are not in `alreadyEarned`. */
export function newBadges(stats: LearnerStats, alreadyEarned: Iterable<string>): BadgeId[] {
  const owned = new Set(alreadyEarned);
  return earnedBadges(stats).filter((id) => !owned.has(id));
}
