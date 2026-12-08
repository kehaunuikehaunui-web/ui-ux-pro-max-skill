import * as Linking from 'expo-linking';

import { requireSupabase } from '@/lib/supabase';

import { AppError } from './errors';

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new AppError('invalid_credentials');
    if (/email not confirmed/i.test(error.message)) throw new AppError('email_not_confirmed', error.message);
    throw error;
  }
}

export type SignUpInput = { displayName: string; email: string; password: string; birthYear: number; locale: 'fr' | 'en' };

/** Returns `needsConfirmation` when the project requires e-mail confirmation. */
export async function signUp(input: SignUpInput): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await requireSupabase().auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      // Read by the `handle_new_user` trigger, which re-checks the minimum age.
      data: { display_name: input.displayName.trim(), birth_year: input.birthYear, locale: input.locale },
    },
  });
  if (error) {
    if (/account_holder_too_young|database error saving new user/i.test(error.message)) throw new AppError('account_holder_too_young');
    // Without custom SMTP, a hosted project only e-mails its organization's team members, a few
    // times per hour: any other address cannot receive the confirmation e-mail.
    if (error.code === 'email_address_not_authorized') throw new AppError('email_delivery_unavailable', error.message);
    if (error.code === 'over_email_send_rate_limit') throw new AppError('email_rate_limited', error.message);
    if (error.code === 'email_address_invalid') throw new AppError('email_invalid', error.message);
    throw new AppError('sign_up_failed', error.message);
  }
  return { needsConfirmation: !data.session };
}

/** Signs out of this device only (other devices keep their session). */
export async function signOut(): Promise<void> {
  await requireSupabase().auth.signOut({ scope: 'local' });
}

export async function sendPasswordReset(email: string): Promise<void> {
  // The link opens the app (khnlearnai://reset-password); the URL must be listed in
  // the project's Auth "Redirect URLs" (supabase/config.jsonc for local dev).
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: Linking.createURL('/reset-password'),
  });
  // Same answer whether or not the address exists (no account enumeration).
  if (error && !/rate limit/i.test(error.message)) return;
  if (error) throw new AppError('email_rate_limited');
}

/** Opens the recovery session carried by a password-reset link. */
export async function openRecoverySession(url: string): Promise<boolean> {
  const client = requireSupabase();
  const [, fragment = ''] = url.split('#');
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const params = new URLSearchParams(fragment || query);
  const code = new URLSearchParams(query).get('code');
  if (code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    return !error;
  }
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!accessToken || !refreshToken) return false;
  const { error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  return !error;
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await requireSupabase().auth.updateUser({ password });
  if (error) throw new AppError('sign_up_failed', error.message);
}
