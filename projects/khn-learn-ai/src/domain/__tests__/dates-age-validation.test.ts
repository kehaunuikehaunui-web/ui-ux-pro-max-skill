import { addDays, diffDays, formatDuration, lastSevenDays, toDayKey } from '../dates';
import { ageBand, ageFromBirthYear, canOwnAccount, courseFitsAge, defaultLevelForAge, isValidBirthYear } from '../age';
import { childProfileSchema, fieldErrors, pinSchema, signUpSchema } from '../validation';

describe('dates', () => {
  it('formats local day keys and moves across months', () => {
    expect(toDayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(diffDays('2026-03-28', '2026-04-02')).toBe(5);
  });
  it('lists the last seven days oldest first', () => {
    expect(lastSevenDays('2026-03-03')).toEqual([
      '2026-02-25', '2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-03',
    ]);
  });
  it('formats durations', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(754)).toBe('12:34');
  });
});

describe('age', () => {
  const now = new Date(2026, 5, 1);
  it('computes age and bands', () => {
    expect(ageFromBirthYear(2010, now)).toBe(16);
    expect(ageBand(8)).toBe('child');
    expect(ageBand(13)).toBe('preteen');
    expect(ageBand(16)).toBe('teen');
    expect(ageBand(30)).toBe('adult');
  });
  it('enforces the minimum account age (15)', () => {
    expect(canOwnAccount(2011, now)).toBe(true);
    expect(canOwnAccount(2012, now)).toBe(false);
  });
  it('validates birth years', () => {
    expect(isValidBirthYear(2015, now)).toBe(true);
    expect(isValidBirthYear(1899, now)).toBe(false);
    expect(isValidBirthYear(2025, now)).toBe(false);
    expect(isValidBirthYear(2010.5, now)).toBe(false);
  });
  it('suggests a level and filters courses by age', () => {
    expect(defaultLevelForAge(9)).toBe('primaire');
    expect(defaultLevelForAge(12)).toBe('college');
    expect(defaultLevelForAge(16)).toBe('lycee');
    expect(defaultLevelForAge(20)).toBe('superieur');
    expect(defaultLevelForAge(40)).toBe('adulte');
    expect(courseFitsAge({ ageMin: 11, ageMax: 15 }, 8)).toBe(false);
    expect(courseFitsAge({ ageMin: 11, ageMax: 15 }, 10)).toBe(true);
    expect(courseFitsAge({ ageMin: 11, ageMax: 15 }, null)).toBe(true);
  });
});

describe('validation', () => {
  const valid = {
    displayName: 'Inès',
    email: ' ines@example.org ',
    password: 'Motdepasse1',
    birthYear: '1995',
    acceptTerms: true,
  };
  it('accepts a valid sign-up and trims/coerces', () => {
    const r = signUpSchema.safeParse(valid);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.email).toBe('ines@example.org');
      expect(r.data.birthYear).toBe(1995);
    }
  });
  it('maps failures to i18n keys per field', () => {
    const r = signUpSchema.safeParse({
      ...valid,
      email: 'nope',
      password: 'short',
      birthYear: String(new Date().getFullYear() - 10),
      acceptTerms: false,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const errors = fieldErrors(r.error);
      expect(errors.email).toBe('auth.invalidEmail');
      expect(errors.password).toBe('auth.passwordTooShort');
      expect(errors.birthYear).toBe('auth.under15');
      expect(errors.acceptTerms).toBe('auth.mustAcceptTerms');
    }
  });
  it('rejects weak passwords', () => {
    const r = signUpSchema.safeParse({ ...valid, password: 'alllowercase1' });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).password).toBe('auth.passwordWeak');
  });
  it('validates child profiles and PINs', () => {
    expect(childProfileSchema.safeParse({ displayName: 'Léo', birthYear: 2017, level: 'primaire' }).success).toBe(true);
    expect(childProfileSchema.safeParse({ displayName: '', birthYear: 2017, level: 'primaire' }).success).toBe(false);
    expect(pinSchema.safeParse('1234').success).toBe(true);
    expect(pinSchema.safeParse('12a4').success).toBe(false);
    expect(pinSchema.safeParse('123').success).toBe(false);
  });
  it('limits child profiles to minors aged 3 to 17 (same rule as the server)', () => {
    const year = new Date().getFullYear();
    const parse = (birthYear: number) => childProfileSchema.safeParse({ displayName: 'Léo', birthYear, level: 'college' });
    expect(parse(year - 3).success).toBe(true);
    expect(parse(year - 17).success).toBe(true);
    const adult = parse(year - 18);
    expect(adult.success).toBe(false);
    if (!adult.success) expect(fieldErrors(adult.error).birthYear).toBe('learners.childAgeInvalid');
    expect(parse(year - 2).success).toBe(false);
  });
});
