/**
 * Spaced repetition (SM-2 family, Anki-style grades). Pure and deterministic:
 * callers pass `now`.
 */
export type SrsGrade = 'again' | 'hard' | 'good' | 'easy';

export type SrsState = {
  ease: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: string; // ISO
};

export const SRS_DEFAULT_EASE = 2.5;
export const SRS_MIN_EASE = 1.3;
export const SRS_MAX_INTERVAL_DAYS = 365;
const AGAIN_DELAY_MINUTES = 10;
const DAY_MS = 86_400_000;

export function newCardState(now: Date): SrsState {
  return {
    ease: SRS_DEFAULT_EASE,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueAt: now.toISOString(),
  };
}

export function reviewCard(state: SrsState, grade: SrsGrade, now: Date): SrsState {
  let { ease, intervalDays, repetitions, lapses } = state;

  if (grade === 'again') {
    return {
      ease: Math.max(SRS_MIN_EASE, round2(ease - 0.2)),
      intervalDays: 0,
      repetitions: 0,
      lapses: lapses + 1,
      dueAt: new Date(now.getTime() + AGAIN_DELAY_MINUTES * 60_000).toISOString(),
    };
  }

  if (grade === 'hard') {
    ease = Math.max(SRS_MIN_EASE, round2(ease - 0.15));
    intervalDays = repetitions === 0 ? 1 : Math.max(1, Math.round(intervalDays * 1.2));
  } else if (grade === 'good') {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 3;
    else intervalDays = Math.max(intervalDays + 1, Math.round(intervalDays * ease));
  } else {
    ease = round2(ease + 0.15);
    if (repetitions === 0) intervalDays = 4;
    else intervalDays = Math.max(intervalDays + 2, Math.round(intervalDays * ease * 1.3));
  }

  intervalDays = Math.min(SRS_MAX_INTERVAL_DAYS, intervalDays);
  return {
    ease,
    intervalDays,
    repetitions: repetitions + 1,
    lapses,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS).toISOString(),
  };
}

export function isDue(state: Pick<SrsState, 'dueAt'>, now: Date): boolean {
  return new Date(state.dueAt).getTime() <= now.getTime();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
