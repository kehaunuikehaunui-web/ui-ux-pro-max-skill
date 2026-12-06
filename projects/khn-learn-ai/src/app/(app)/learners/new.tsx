import type { SchoolLevel } from '@shared/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Chip, Screen, Text, TextField } from '@/components/ui';
import { ageFromBirthYear, defaultLevelForAge } from '@/domain/age';
import { childProfileSchema, fieldErrors } from '@/domain/validation';
import { notify } from '@/lib/dialogs';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';
import { userMessage } from '@/services/errors';
import { createChildProfile } from '@/services/family';
import { spacing } from '@/theme/tokens';

const LEVELS: SchoolLevel[] = ['primaire', 'college', 'lycee'];

export default function NewChildScreen() {
  const { t } = useTranslation();
  const { isGuest } = useAppSession();
  const online = useOnline();
  const [name, setName] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [level, setLevel] = useState<SchoolLevel | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const year = Number(birthYear);
  const suggested = birthYear.length === 4 && Number.isInteger(year) ? defaultLevelForAge(ageFromBirthYear(year)) : null;
  const effectiveLevel = level ?? (suggested && LEVELS.includes(suggested) ? suggested : 'primaire');

  const submit = async () => {
    setError(null);
    const parsed = childProfileSchema.safeParse({ displayName: name, birthYear, level: effectiveLevel });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await createChildProfile(parsed.data);
      notify(t('learners.created'));
      router.back();
    } catch (e) {
      setError(userMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  if (isGuest) {
    return (
      <Screen>
        <Banner tone="info" message={t('learners.accountRequired')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={<Button label={t('common.create')} size="lg" fullWidth loading={busy} disabled={!online} onPress={submit} testID="child-submit" />}
    >
      <Text color="textSecondary">{t('learners.childHint')}</Text>
      {!online ? <Banner tone="warning" icon="cloud-offline-outline" message={t('learners.onlineRequired')} /> : null}
      {error ? <Banner tone="danger" message={error} /> : null}
      <TextField
        label={t('learners.childName')}
        value={name}
        onChangeText={setName}
        maxLength={40}
        autoCapitalize="words"
        error={errors.displayName ? t(errors.displayName as 'common.required') : undefined}
        testID="child-name"
      />
      <TextField
        label={t('learners.childBirthYear')}
        value={birthYear}
        onChangeText={(v) => setBirthYear(v.replace(/\D/g, '').slice(0, 4))}
        keyboardType="number-pad"
        maxLength={4}
        error={errors.birthYear ? t(errors.birthYear as 'common.required') : undefined}
        testID="child-birth-year"
      />
      <Text variant="callout">{t('learners.childLevel')}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {LEVELS.map((l) => (
          <Chip key={l} label={t(`levels.${l}`)} role="radio" selected={effectiveLevel === l} onPress={() => setLevel(l)} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
