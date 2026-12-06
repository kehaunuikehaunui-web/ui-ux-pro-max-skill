import { afterAttempt, initialPinLock, isLocked, minutesLeft, PIN_MAX_ATTEMPTS } from '../pin-lock';

describe('parental PIN lockout', () => {
  it('locks after 5 failures, with increasing delays', () => {
    let s = initialPinLock;
    const now = 1_000_000;
    for (let i = 0; i < PIN_MAX_ATTEMPTS - 1; i++) {
      s = afterAttempt(s, false, now);
      expect(isLocked(s, now)).toBe(false);
    }
    s = afterAttempt(s, false, now);
    expect(isLocked(s, now)).toBe(true);
    expect(minutesLeft(s, now)).toBe(1);
    expect(isLocked(s, now + 61_000)).toBe(false);
    for (let i = 0; i < PIN_MAX_ATTEMPTS; i++) s = afterAttempt(s, false, now + 61_000);
    expect(minutesLeft(s, now + 61_000)).toBe(5);
  });

  it('a correct PIN resets the counters', () => {
    const s = afterAttempt(afterAttempt(initialPinLock, false, 0), true, 0);
    expect(s).toEqual(initialPinLock);
  });
});
