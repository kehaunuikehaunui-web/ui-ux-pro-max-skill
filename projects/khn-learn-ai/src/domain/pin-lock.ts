/** Parental PIN brute-force protection (pure, testable). */
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCK_MINUTES = [1, 5, 15, 60] as const;

export type PinLockState = { failures: number; lockouts: number; lockedUntil: number | null };

export const initialPinLock: PinLockState = { failures: 0, lockouts: 0, lockedUntil: null };

export function isLocked(state: PinLockState, now: number): boolean {
  return state.lockedUntil !== null && now < state.lockedUntil;
}

export function minutesLeft(state: PinLockState, now: number): number {
  return state.lockedUntil ? Math.max(1, Math.ceil((state.lockedUntil - now) / 60_000)) : 0;
}

/** After each attempt: success resets; every 5 failures locks for an increasing delay. */
export function afterAttempt(state: PinLockState, success: boolean, now: number): PinLockState {
  if (success) return initialPinLock;
  const failures = state.failures + 1;
  if (failures < PIN_MAX_ATTEMPTS) return { ...state, failures, lockedUntil: null };
  const minutes = PIN_LOCK_MINUTES[Math.min(state.lockouts, PIN_LOCK_MINUTES.length - 1)];
  return { failures: 0, lockouts: state.lockouts + 1, lockedUntil: now + minutes * 60_000 };
}
