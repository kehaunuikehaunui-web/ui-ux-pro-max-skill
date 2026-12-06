import type { SchoolLevel } from '@shared/contracts';

/** France: digital majority for consenting to data processing (RGPD art. 8 / loi 2018). */
export const MIN_ACCOUNT_AGE = 15;
export const MIN_BIRTH_YEAR = 1900;

export type AgeBand = 'child' | 'preteen' | 'teen' | 'adult';

export function ageFromBirthYear(birthYear: number, now: Date = new Date()): number {
  return now.getFullYear() - birthYear;
}

export function ageBand(age: number): AgeBand {
  if (age < 11) return 'child';
  if (age < 15) return 'preteen';
  if (age < 18) return 'teen';
  return 'adult';
}

export function canOwnAccount(birthYear: number, now: Date = new Date()): boolean {
  return ageFromBirthYear(birthYear, now) >= MIN_ACCOUNT_AGE;
}

export function isValidBirthYear(year: number, now: Date = new Date()): boolean {
  return Number.isInteger(year) && year >= MIN_BIRTH_YEAR && year <= now.getFullYear() - 3;
}

/** Sensible default level from age (editable by the user). */
export function defaultLevelForAge(age: number): SchoolLevel {
  if (age < 11) return 'primaire';
  if (age < 15) return 'college';
  if (age < 18) return 'lycee';
  if (age < 23) return 'superieur';
  return 'adulte';
}

/** Whether a course's age range suits a learner (null age = unknown → allowed). */
export function courseFitsAge(course: { ageMin: number; ageMax: number }, age: number | null): boolean {
  if (age === null) return true;
  return age >= course.ageMin - 1 && age <= course.ageMax + 2;
}
