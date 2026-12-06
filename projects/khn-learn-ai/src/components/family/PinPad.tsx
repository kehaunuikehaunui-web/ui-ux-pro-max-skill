import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner, Button, TextField } from '@/components/ui';
import { pinSchema } from '@/domain/validation';
import { verifyParentPin } from '@/services/parental-pin';

/** Inline parent-code check (used where a modal route cannot be shown). */
export function PinPad({ onSuccess, submitLabel }: { onSuccess: () => void; submitLabel: string }) {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!pinSchema.safeParse(pin).success) {
      setError(t('parental.pinWrong'));
      return;
    }
    setBusy(true);
    try {
      const result = await verifyParentPin(pin);
      if (result.ok) {
        setError(null);
        onSuccess();
        return;
      }
      setPin('');
      setError(result.lockedMinutes ? t('parental.pinLocked', { minutes: result.lockedMinutes }) : t('parental.pinWrong'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {error ? <Banner tone="danger" message={error} /> : null}
      <TextField
        label={t('parental.pinEnter')}
        value={pin}
        onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={6}
        onSubmitEditing={submit}
        testID="pinpad-input"
      />
      <Button label={submitLabel} loading={busy} onPress={submit} fullWidth testID="pinpad-submit" />
    </>
  );
}
