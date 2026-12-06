import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Screen, Text, TextField } from '@/components/ui';
import { pinSchema } from '@/domain/validation';
import { notify } from '@/lib/dialogs';
import { useAppSession } from '@/providers/SessionProvider';
import { signIn } from '@/services/auth';
import { userMessage } from '@/services/errors';
import { hasParentPin, setParentPin, verifyParentPin } from '@/services/parental-pin';
import { useSession } from '@/stores/session';

type Mode = 'loading' | 'setup' | 'verify' | 'password';

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/**
 * Parent code gate. `next` = what to do once the code is created/checked:
 * `exit` (leave child mode), `switch:<id>` (use another profile),
 * `parental:<id>` (parental settings of a child), `change` (new code).
 */
export default function PinScreen() {
  const { next = 'exit' } = useLocalSearchParams<{ next?: string }>();
  const { t } = useTranslation();
  const { selfLearner, isChildMode } = useAppSession();
  const email = useSession((s) => s.email);
  const [mode, setMode] = useState<Mode>('loading');
  const [verified, setVerified] = useState(false);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void hasParentPin().then((exists) => {
      // In child mode without a code on this device, a child must not be able
      // to create one: the account password is required instead.
      if (exists) setMode('verify');
      else setMode(isChildMode ? 'password' : 'setup');
    });
    // Mode is decided once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const proceed = () => {
    if (next === 'exit') {
      if (selfLearner) useSession.getState().setActiveLearner(selfLearner.id);
      router.dismissTo('/');
    } else if (next.startsWith('switch:')) {
      useSession.getState().setActiveLearner(next.slice('switch:'.length));
      router.dismissTo('/');
    } else if (next.startsWith('parental:')) {
      router.replace({ pathname: '/parental/[learnerId]', params: { learnerId: next.slice('parental:'.length) } });
    } else router.back();
  };

  const submit = async () => {
    setError(null);
    if (mode === 'password') {
      if (!email || !password) return;
      setBusy(true);
      try {
        await signIn(email, password);
        proceed();
      } catch (e) {
        setError(userMessage(e, t));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!pinSchema.safeParse(pin).success) {
      setError(t('parental.pinSetupHint'));
      return;
    }
    setBusy(true);
    try {
      if (mode === 'setup') {
        if (pin !== confirm) {
          setError(t('parental.pinMismatch'));
          return;
        }
        await setParentPin(pin);
        if (next === 'change') {
          notify(t('parental.pinSet'));
          router.back();
        } else proceed();
        return;
      }
      const result = await verifyParentPin(pin);
      if (!result.ok) {
        setPin('');
        setError(result.lockedMinutes ? t('parental.pinLocked', { minutes: result.lockedMinutes }) : t('parental.pinWrong'));
        return;
      }
      if (next === 'change' && !verified) {
        setVerified(true);
        setPin('');
        setMode('setup');
        return;
      }
      proceed();
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'loading') return <Screen>{null}</Screen>;

  const title = mode === 'setup' ? t(next === 'change' ? 'parental.changePin' : 'parental.pinSetupTitle') : t('parental.pinEnter');
  const hint = mode === 'setup' ? t('parental.pinSetupHint') : mode === 'password' ? t('parental.passwordFallback') : t('learners.parentPinRequired');

  return (
    <Screen footer={<Button label={t('common.confirm')} size="lg" fullWidth loading={busy} onPress={submit} testID="pin-submit" />}>
      <Text variant="title2" accessibilityRole="header">
        {title}
      </Text>
      <Text color="textSecondary">{hint}</Text>
      {error ? <Banner tone="danger" message={error} /> : null}
      {mode === 'password' ? (
        <TextField
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          onSubmitEditing={submit}
          testID="pin-password"
        />
      ) : (
        <>
          <TextField
            key={mode}
            label={t('parental.pinEnter')}
            value={pin}
            onChangeText={(v) => setPin(digits(v))}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            autoFocus
            onSubmitEditing={mode === 'verify' ? submit : undefined}
            testID="pin-input"
          />
          {mode === 'setup' ? (
            <TextField
              label={t('parental.pinConfirm')}
              value={confirm}
              onChangeText={(v) => setConfirm(digits(v))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              onSubmitEditing={submit}
              testID="pin-confirm"
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
