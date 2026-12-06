import {
  computeStreak,
  earnedBadges,
  flashcardXpAllowance,
  levelFromXp,
  newBadges,
  xpForExam,
  xpForQuiz,
  xpThreshold,
  type LearnerStats,
} from '../gamification';

describe('XP', () => {
  it('scales quiz XP and adds a perfect bonus', () => {
    expect(xpForQuiz(0)).toBe(0);
    expect(xpForQuiz(50)).toBe(25);
    expect(xpForQuiz(100)).toBe(60);
    expect(xpForQuiz(140)).toBe(60);
    expect(xpForExam(75)).toBe(75);
  });
  it('caps flashcard XP per day', () => {
    expect(flashcardXpAllowance(0)).toBe(50);
    expect(flashcardXpAllowance(48)).toBe(2);
    expect(flashcardXpAllowance(80)).toBe(0);
  });
});

describe('levels', () => {
  it('uses 50·n·(n−1) thresholds', () => {
    expect([1, 2, 3, 4, 5].map(xpThreshold)).toEqual([0, 100, 300, 600, 1000]);
  });
  it('derives level and progress', () => {
    expect(levelFromXp(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForNextLevel: 100, progress: 0 });
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    const l = levelFromXp(450);
    expect(l.level).toBe(3);
    expect(l.xpIntoLevel).toBe(150);
    expect(l.xpForNextLevel).toBe(150);
    expect(l.progress).toBeCloseTo(0.5);
    expect(levelFromXp(-20).level).toBe(1);
  });
});

describe('computeStreak', () => {
  it('handles no activity', () => {
    expect(computeStreak([], '2026-03-10')).toEqual({ current: 0, best: 0, activeToday: false });
  });
  it('counts consecutive days ending today', () => {
    const s = computeStreak(['2026-03-08', '2026-03-09', '2026-03-10'], '2026-03-10');
    expect(s).toEqual({ current: 3, best: 3, activeToday: true });
  });
  it('keeps the streak alive until the end of the next day', () => {
    expect(computeStreak(['2026-03-08', '2026-03-09'], '2026-03-10').current).toBe(2);
    expect(computeStreak(['2026-03-08', '2026-03-09'], '2026-03-11').current).toBe(0);
  });
  it('tracks the best streak and ignores duplicates', () => {
    const s = computeStreak(
      ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-04', '2026-03-09', '2026-03-10'],
      '2026-03-10',
    );
    expect(s).toEqual({ current: 2, best: 4, activeToday: true });
  });
  it('crosses month and DST boundaries', () => {
    const s = computeStreak(['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31', '2026-04-01'], '2026-04-01');
    expect(s.current).toBe(5);
  });
});

describe('badges', () => {
  const zero: LearnerStats = {
    lessonsCompleted: 0,
    quizzesCompleted: 0,
    perfectQuizzes: 0,
    bestStreak: 0,
    totalXp: 0,
    flashcardsReviewed: 0,
    coursesCompleted: 0,
    distinctSubjects: 0,
  };
  it('awards nothing at start', () => {
    expect(earnedBadges(zero)).toEqual([]);
  });
  it('awards badges by rule and reports only new ones', () => {
    const stats = { ...zero, lessonsCompleted: 2, quizzesCompleted: 1, bestStreak: 7, distinctSubjects: 3 };
    expect(earnedBadges(stats)).toEqual(['first_lesson', 'first_quiz', 'streak_3', 'streak_7', 'explorer']);
    expect(newBadges(stats, ['first_lesson', 'streak_3'])).toEqual(['first_quiz', 'streak_7', 'explorer']);
  });
});
