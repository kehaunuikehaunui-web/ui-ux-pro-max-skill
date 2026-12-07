import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import { Banner, Button, Screen, Text, TextField } from '@/components/ui';
import { passwordSchema } from '@/domain/validation';
import { supabase } from '@/lib/supabase';
import { openRecoverySession, updatePassword } from '@/services/auth';
import { userMessage } from '@/services/errors';

/** Target of the password-reset e-mail link (deep link on mobile, URL on web). */
export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const url = Linking.useURL();
  // Without a backend there is no recovery session to open.
  const [ready, setReady] = useState<boolean | null>(() => (supabase ? null : false));
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    if (Platform.OS === 'web') {
      // supabase-js reads the tokens from the URL itself (detectSessionInUrl).
      void supabase.auth.getSession().then(({ data }) => setReady(!!data.session));
      return;
    }
    if (!url) return;
    void openRecoverySession(url).then(setReady);
  }, [url]);

  const submit = async () => {
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) {
      setError(t(parsed.error.issues[0].message as 'auth.passwordTooShort'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await updatePassword(parsed.data);
      setDone(true);
    } catch (e) {
      setError(userMessage(e, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      insetTop
      footer={
        done ? (
          <Button label={t('common.continue')} size="lg" fullWidth onPress={() => router.replace('/')} testID="reset-continue" />
        ) : (
          <Button label={t('auth.resetPassword')} size="lg" fullWidth loading={loading} disabled={!ready} onPress={submit} testID="reset-submit" />
        )
      }
    >
      <Text variant="title1" accessibilityRole="header">
        {t('auth.resetPassword')}
      </Text>
      {ready === false ? <Banner tone="danger" message={t('errors.sessionExpired')} /> : null}
      {done ? (
        <Banner tone="success" message={t('common.done')} />
      ) : (
        <TextField
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          error={error}
          helper={t('auth.passwordHint')}
          secure
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="new-password"
          textContentType="newPassword"
          testID="reset-password"
        />
      )}
    </Screen>
  );
}
