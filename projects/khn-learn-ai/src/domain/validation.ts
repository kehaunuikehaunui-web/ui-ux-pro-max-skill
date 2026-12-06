import { z } from 'zod';

import { SchoolLevelSchema } from '@shared/contracts';

import { ageFromBirthYear, canOwnAccount, isValidBirthYear } from './age';

/**
 * Form schemas. Messages are i18n keys (resolved in the UI), never raw text.
 * Password policy mirrors the Supabase Auth config (min 10, lower+upper+digit).
 */
export const PASSWORD_MIN_LENGTH = 10;

export const emailSchema = z.string().trim().pipe(z.email({ message: 'auth.invalidEmail' }));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { message: 'auth.passwordTooShort' })
  .refine((v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), {
    message: 'auth.passwordWeak',
  });

export const birthYearSchema = z.coerce
  .number({ message: 'auth.birthYearInvalid' })
  .int({ message: 'auth.birthYearInvalid' })
  .refine((y) => isValidBirthYear(y), { message: 'auth.birthYearInvalid' });

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, { message: 'common.required' }).max(40),
  email: emailSchema,
  password: passwordSchema,
  birthYear: birthYearSchema.refine((y) => canOwnAccount(y), { message: 'auth.under15' }),
  acceptTerms: z.literal(true, { message: 'auth.mustAcceptTerms' }),
});
export type SignUpInput = z.input<typeof signUpSchema>;

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { message: 'common.required' }),
});

/** Same bounds as the server trigger `tg_learners_guard` (child profiles are minors, 3+). */
export const CHILD_MIN_AGE = 3;
export const CHILD_MAX_AGE = 17;

export const childProfileSchema = z.object({
  displayName: z.string().trim().min(1, { message: 'common.required' }).max(40),
  birthYear: birthYearSchema.refine(
    (y) => ageFromBirthYear(y) >= CHILD_MIN_AGE && ageFromBirthYear(y) <= CHILD_MAX_AGE,
    { message: 'learners.childAgeInvalid' },
  ),
  level: SchoolLevelSchema,
});

export const pinSchema = z.string().regex(/^\d{4,6}$/);

export const flashcardSchema = z.object({
  front: z.string().trim().min(1, { message: 'common.required' }).max(500),
  back: z.string().trim().min(1, { message: 'common.required' }).max(1000),
});

export const memoryNoteSchema = z.string().trim().min(2).max(280);

/** First error message key per field, for inline form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
