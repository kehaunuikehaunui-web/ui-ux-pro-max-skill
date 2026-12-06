import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Screen, Text, TextField, type TextFieldHandle } from '@/components/ui';
import { fieldErrors, signInSchema } from '@/domain/validation';
import { signIn } from '@/services/auth';
import { userMessage } from '@/services/errors';
import { spacing } from '@/theme/tokens';

export default function SignInScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextFieldHandle>(null);

  const submit = async () => {
    setFormError(null);
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
      // The session provider routes to onboarding or the app.
    } catch (error) {
      setFormError(userMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      footer={<Button label={t('auth.signIn')} size="lg" fullWidth loading={loading} onPress={submit} testID="sign-in-submit" />}
    >
      <Text variant="title1" accessibilityRole="header">
        {t('auth.signIn')}
      </Text>
      {formError ? <Banner tone="danger" message={formError} /> : null}
      <View style={styles.form}>
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          error={errors.email ? t(errors.email as 'auth.invalidEmail') : null}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          icon="mail-outline"
          testID="sign-in-email"
        />
        <TextField
          ref={passwordRef}
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          error={errors.password ? t(errors.password as 'common.required') : null}
          secure
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          icon="lock-closed-outline"
          testID="sign-in-password"
        />
        <Button label={t('auth.forgotPassword')} variant="ghost" size="sm" onPress={() => router.push('/forgot-password')} style={styles.start} />
      </View>
      <View style={styles.row}>
        <Text color="textSecondary">{t('auth.noAccount')}</Text>
        <Link href="/sign-up" replace style={styles.link}>
          <Text variant="bodyStrong" color="primaryText">
            {t('auth.createAccount')}
          </Text>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  start: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  link: { paddingVertical: spacing.sm },
});
