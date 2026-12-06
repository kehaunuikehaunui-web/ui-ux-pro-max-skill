import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Chip, Screen, Text, TextField } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';
import { userMessage } from '@/services/errors';
import { sendReport, type ReportReason, type ReportTarget } from '@/services/reports';
import { spacing } from '@/theme/tokens';

const REASONS: ReportReason[] = ['incorrect', 'inappropriate', 'harmful', 'other'];
const TARGETS: ReportTarget[] = ['course', 'lesson', 'question', 'message'];

export default function ReportScreen() {
  const params = useLocalSearchParams<{ targetType?: string; targetId?: string }>();
  const { t } = useTranslation();
  const { isGuest, learner } = useAppSession();
  const online = useOnline();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targetType = TARGETS.find((x) => x === params.targetType);
  const valid = !!targetType && !!params.targetId;

  const submit = async () => {
    if (!targetType || !params.targetId || !reason) return;
    setBusy(true);
    setError(null);
    try {
      await sendReport({ targetType, targetId: params.targetId, reason, details, learnerId: learner?.id ?? null });
      notify(t('report.sent'));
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
        <Banner tone="info" message={t('errors.aiAccountRequired')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button label={t('common.send')} size="lg" fullWidth loading={busy} disabled={!valid || !reason || !online} onPress={submit} testID="report-submit" />
      }
    >
      {!valid ? <Banner tone="danger" message={t('errors.notFound')} /> : null}
      {!online ? <Banner tone="warning" icon="cloud-offline-outline" message={t('settings.onlineRequired')} /> : null}
      {error ? <Banner tone="danger" message={error} /> : null}
      <Text variant="callout">{t('report.reason')}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {REASONS.map((r) => (
          <Chip key={r} label={t(`report.reasons.${r}`)} role="radio" selected={reason === r} onPress={() => setReason(r)} testID={`report-reason-${r}`} />
        ))}
      </View>
      <TextField label={t('report.details')} value={details} onChangeText={setDetails} multiline maxLength={1000} testID="report-details" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
