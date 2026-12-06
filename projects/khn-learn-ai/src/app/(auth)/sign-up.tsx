import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Chip, Screen, Text, TextField } from '@/components/ui';
import { fieldErrors, signUpSchema } from '@/domain/validation';
import { useLanguageSync } from '@/i18n/useLanguageSync';
import { signUp } from '@/services/auth';
import { userMessage } from '@/services/errors';
import { spacing } from '@/theme/tokens';

export default function SignUpScreen() {
  const { t } = useTranslation();
  const language = useLanguageSync();
  const [form, setForm] = useState({ displayName: '', email: '', password: '', birthYear: '', acceptTerms: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const err = (key: string) => (errors[key] ? t(errors[key] as 'common.required') : null);

  const submit = async () => {
    setFormError(null);
    const parsed = signUpSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const { needsConfirmation } = await signUp({ ...parsed.data, locale: language });
      if (needsConfirmation) setConfirmation(true);
    } catch (error) {
      setFormError(userMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  if (confirmation) {
    return (
      <Screen>
        <Banner tone="success" icon="mail-open-outline" title={t('auth.createAccount')} message={t('auth.confirmEmail')} />
        <Link href="/sign-in" replace style={styles.link}>
          <Text variant="bodyStrong" color="primaryText">
            {t('auth.signIn')}
          </Text>
        </Link>
      </Screen>
    );
  }

  return (
    <Screen
      footer={<Button label={t('auth.createAccount')} size="lg" fullWidth loading={loading} onPress={submit} testID="sign-up-submit" />}
    >
      <Text variant="title1" accessibilityRole="header">
        {t('auth.createAccount')}
      </Text>
      {formError ? <Banner tone="danger" message={formError} /> : null}
      <View style={styles.form}>
        <TextField
          label={t('auth.displayName')}
          value={form.displayName}
          onChangeText={(v) => set('displayName', v)}
          error={err('displayName')}
          autoComplete="given-name"
          maxLength={40}
          icon="person-outline"
          testID="sign-up-name"
        />
        <TextField
          label={t('auth.email')}
          value={form.email}
          onChangeText={(v) => set('email', v)}
          error={err('email')}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          icon="mail-outline"
          testID="sign-up-email"
        />
        <TextField
          label={t('auth.password')}
          value={form.password}
          onChangeText={(v) => set('password', v)}
          error={err('password')}
          helper={t('auth.passwordHint')}
          secure
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="new-password"
          textContentType="newPassword"
          icon="lock-closed-outline"
          testID="sign-up-password"
        />
        <TextField
          label={t('auth.birthYear')}
          value={form.birthYear}
          onChangeText={(v) => set('birthYear', v.replace(/\D/g, '').slice(0, 4))}
          error={err('birthYear')}
          helper={t('auth.birthYearHint')}
          keyboardType="number-pad"
          maxLength={4}
          icon="calendar-outline"
          testID="sign-up-birth-year"
        />
        <Chip
          label={t('auth.acceptTerms')}
          role="checkbox"
          selected={form.acceptTerms}
          onPress={() => set('acceptTerms', !form.acceptTerms)}
          icon={form.acceptTerms ? 'checkbox' : 'square-outline'}
          testID="sign-up-terms"
        />
        {errors.acceptTerms ? <Banner tone="danger" message={t('auth.mustAcceptTerms')} /> : null}
      </View>
      <View style={styles.row}>
        <Text color="textSecondary">{t('auth.haveAccount')}</Text>
        <Link href="/sign-in" replace style={styles.link}>
          <Text variant="bodyStrong" color="primaryText">
            {t('auth.signIn')}
          </Text>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  link: { paddingVertical: spacing.sm },
});
