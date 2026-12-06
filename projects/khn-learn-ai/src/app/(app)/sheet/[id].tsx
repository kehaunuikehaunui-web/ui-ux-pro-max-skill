import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, View } from 'react-native';

import { Button, EmptyState, Markdown, Screen, Skeleton } from '@/components/ui';
import { getDb } from '@/db/client';
import { deleteSheet } from '@/db/revision';
import { useSheet } from '@/hooks/queries';
import { confirmAsync } from '@/lib/dialogs';
import { markdownToPlainText } from '@/lib/markdown';
import { invalidateLearning } from '@/lib/query';
import { useLearner } from '@/providers/SessionProvider';
import { scheduleSync } from '@/services/sync';
import { radii, spacing } from '@/theme/tokens';

export default function SheetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const learner = useLearner();
  const sheet = useSheet(id);

  if (sheet.isPending) {
    return (
      <Screen>
        <Skeleton height={300} radius={radii.lg} />
      </Screen>
    );
  }
  const s = sheet.data;
  if (!s) {
    return (
      <Screen>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} />
      </Screen>
    );
  }

  const remove = async () => {
    if (!(await confirmAsync({ title: t('common.delete'), message: s.title, confirmLabel: t('common.delete'), cancelLabel: t('common.cancel'), destructive: true }))) return;
    await deleteSheet(getDb(), s.id);
    scheduleSync();
    invalidateLearning(learner.id);
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: s.title }} />
      <Markdown source={s.content} />
      <View style={styles.actions}>
        <Button label={t('common.share')} variant="secondary" icon="share-outline" onPress={() => Share.share({ title: s.title, message: markdownToPlainText(s.content) })} style={styles.flex} />
        <Button label={t('common.delete')} variant="ghost" icon="trash-outline" onPress={remove} style={styles.flex} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  flex: { flex: 1 },
});
