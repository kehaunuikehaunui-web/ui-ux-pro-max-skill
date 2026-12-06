import { isDue, newCardState, reviewCard } from '../srs';

const NOW = new Date('2026-03-01T10:00:00Z');
const days = (n: number) => n * 86_400_000;

describe('SM-2 scheduling', () => {
  it('starts due immediately', () => {
    const s = newCardState(NOW);
    expect(s).toMatchObject({ ease: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 });
    expect(isDue(s, NOW)).toBe(true);
  });

  it('grows intervals on successful reviews', () => {
    let s = newCardState(NOW);
    s = reviewCard(s, 'good', NOW);
    expect(s.intervalDays).toBe(1);
    s = reviewCard(s, 'good', NOW);
    expect(s.intervalDays).toBe(3);
    s = reviewCard(s, 'good', NOW);
    expect(s.intervalDays).toBe(8); // round(3 * 2.5) = 8
    expect(new Date(s.dueAt).getTime() - NOW.getTime()).toBe(days(8));
    expect(isDue(s, NOW)).toBe(false);
  });

  it('resets on "again" and lowers ease, never under the floor', () => {
    let s = newCardState(NOW);
    s = reviewCard(s, 'good', NOW);
    s = reviewCard(s, 'again', NOW);
    expect(s.repetitions).toBe(0);
    expect(s.lapses).toBe(1);
    expect(s.ease).toBeCloseTo(2.3);
    expect(new Date(s.dueAt).getTime() - NOW.getTime()).toBe(10 * 60_000);
    for (let i = 0; i < 20; i++) s = reviewCard(s, 'again', NOW);
    expect(s.ease).toBeCloseTo(1.3);
  });

  it('rewards "easy" and caps the interval', () => {
    let s = reviewCard(newCardState(NOW), 'easy', NOW);
    expect(s.intervalDays).toBe(4);
    expect(s.ease).toBeCloseTo(2.65);
    for (let i = 0; i < 10; i++) s = reviewCard(s, 'easy', NOW);
    expect(s.intervalDays).toBe(365);
  });

  it('"hard" grows slowly', () => {
    let s = reviewCard(newCardState(NOW), 'good', NOW); // 1 day
    s = reviewCard(s, 'good', NOW); // 3 days
    s = reviewCard(s, 'hard', NOW);
    expect(s.intervalDays).toBe(4); // round(3 * 1.2)
    expect(s.ease).toBeCloseTo(2.35);
  });
});
