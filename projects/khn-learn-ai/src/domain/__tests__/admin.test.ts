import { canAccess, compactNumber, fillUsageDays, isKnownModel, isStaffRole, moveSubject, niceCeil, parseDailyLimit } from '../admin';

describe('canAccess', () => {
  it('gives every section to admins', () => {
    for (const s of ['overview', 'users', 'courses', 'reports', 'assistants', 'subjects', 'audit'] as const) expect(canAccess('admin', s)).toBe(true);
  });

  it('limits moderators to courses and reports', () => {
    expect(canAccess('moderator', 'courses')).toBe(true);
    expect(canAccess('moderator', 'reports')).toBe(true);
    expect(canAccess('moderator', 'users')).toBe(false);
    expect(canAccess('moderator', 'assistants')).toBe(false);
    expect(canAccess('moderator', 'overview')).toBe(false);
  });

  it('gives nothing to members', () => {
    expect(canAccess('member', 'reports')).toBe(false);
    expect(isStaffRole('member')).toBe(false);
    expect(isStaffRole('moderator')).toBe(true);
  });
});

describe('isKnownModel / parseDailyLimit', () => {
  it('accepts only the offered models', () => {
    expect(isKnownModel('claude-opus-5-5')).toBe(true);
    expect(isKnownModel('claude-haiku-5-5')).toBe(true);
    expect(isKnownModel('gpt-4')).toBe(false);
  });

  it('parses limits within the database bounds', () => {
    expect(parseDailyLimit(' 120 ')).toBe(120);
    expect(parseDailyLimit('0')).toBe(0);
    expect(parseDailyLimit('5000')).toBe(5000);
    expect(parseDailyLimit('5001')).toBeNull();
    expect(parseDailyLimit('-3')).toBeNull();
    expect(parseDailyLimit('12.5')).toBeNull();
    expect(parseDailyLimit('')).toBeNull();
  });
});

describe('fillUsageDays', () => {
  const now = new Date('2026-12-07T10:00:00Z');

  it('returns the last N UTC days oldest first, zero-filled', () => {
    const days = fillUsageDays(
      [
        { day: '2026-12-05', requests: 4, input_tokens: 100, output_tokens: 50, blocked: 1 },
        { day: '2026-12-07', requests: 2, input_tokens: 10, output_tokens: 5, blocked: 0 },
        { day: '2026-11-20', requests: 99, input_tokens: 0, output_tokens: 0, blocked: 0 },
      ],
      3,
      now,
    );
    expect(days).toEqual([
      { day: '2026-12-05', requests: 4, tokens: 150, blocked: 1 },
      { day: '2026-12-06', requests: 0, tokens: 0, blocked: 0 },
      { day: '2026-12-07', requests: 2, tokens: 15, blocked: 0 },
    ]);
  });

  it('crosses month boundaries', () => {
    const days = fillUsageDays([], 7, new Date('2026-03-02T00:30:00Z'));
    expect(days.map((d) => d.day)).toEqual(['2026-02-24', '2026-02-25', '2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  });
});

describe('niceCeil', () => {
  it('rounds up to 1, 2 or 5 × 10ⁿ', () => {
    expect(niceCeil(0)).toBe(1);
    expect(niceCeil(1)).toBe(1);
    expect(niceCeil(7)).toBe(10);
    expect(niceCeil(13)).toBe(20);
    expect(niceCeil(42)).toBe(50);
    expect(niceCeil(500)).toBe(500);
    expect(niceCeil(501)).toBe(1000);
  });
});

describe('compactNumber', () => {
  it('keeps small numbers in full', () => {
    expect(compactNumber(1284, 'en')).toBe('1,284');
    expect(compactNumber(9999, 'en')).toBe('9,999');
  });

  it('compacts large numbers per locale', () => {
    expect(compactNumber(12_940, 'en')).toBe('12.9K');
    expect(compactNumber(1_250_000, 'en')).toBe('1.3M');
    expect(compactNumber(12_940, 'fr')).toBe('12,9 k');
  });
});

describe('moveSubject', () => {
  const subjects = [
    { id: 'maths', position: 1 },
    { id: 'francais', position: 2 },
    { id: 'sciences', position: 3 },
  ];

  it('swaps with the neighbour and returns only changed rows', () => {
    expect(moveSubject(subjects, 'sciences', -1)).toEqual([
      { id: 'sciences', position: 2 },
      { id: 'francais', position: 3 },
    ]);
  });

  it('renumbers gaps and duplicates', () => {
    const messy = [
      { id: 'a', position: 5 },
      { id: 'b', position: 5 },
      { id: 'c', position: 9 },
    ];
    expect(moveSubject(messy, 'c', -1)).toEqual([
      { id: 'a', position: 1 },
      { id: 'c', position: 2 },
      { id: 'b', position: 3 },
    ]);
  });

  it('does nothing at the edges or for unknown ids', () => {
    expect(moveSubject(subjects, 'maths', -1)).toEqual([]);
    expect(moveSubject(subjects, 'sciences', 1)).toEqual([]);
    expect(moveSubject(subjects, 'nope', 1)).toEqual([]);
  });
});
