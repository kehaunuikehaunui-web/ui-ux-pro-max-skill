import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Screen, Text, TextField } from '@/components/ui';
import { emailSchema } from '@/domain/validation';
import { sendPasswordReset } from '@/services/auth';
import { userMessage } from '@/services/errors';

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(t('auth.invalidEmail'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await sendPasswordReset(parsed.data);
      setSent(true);
    } catch (e) {
      setError(userMessage(e, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen footer={sent ? null : <Button label={t('auth.resetPassword')} size="lg" fullWidth loading={loading} onPress={submit} testID="forgot-submit" />}>
      <Text variant="title1" accessibilityRole="header">
        {t('auth.resetPassword')}
      </Text>
      <Text color="textSecondary">{t('auth.resetInstructions')}</Text>
      {sent ? (
        <Banner tone="success" message={t('auth.resetSent')} />
      ) : (
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          error={error}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          icon="mail-outline"
          onSubmitEditing={submit}
          testID="forgot-email"
        />
      )}
    </Screen>
  );
}
