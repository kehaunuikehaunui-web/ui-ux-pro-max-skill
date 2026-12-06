import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, IconButton, Pill, Screen, SectionHeader, Text, TextField, ToggleRow } from '@/components/ui';
import { getDb } from '@/db/client';
import { addMemory, clearMemory, deleteMemory, updateLearnerLocal } from '@/db/people';
import type { MemoryKind } from '@/db/types';
import { memoryNoteSchema } from '@/domain/validation';
import { useMemory } from '@/hooks/queries';
import { confirmAsync } from '@/lib/dialogs';
import { qk, queryClient } from '@/lib/query';
import { useLearner } from '@/providers/SessionProvider';
import { scheduleSync } from '@/services/sync';
import type { ToneKey } from '@/theme/themes';
import { spacing } from '@/theme/tokens';

const KINDS: MemoryKind[] = ['preference', 'goal', 'difficulty', 'strength', 'note'];
const KIND_TONE: Record<MemoryKind, ToneKey> = { strength: 'green', difficulty: 'orange', preference: 'blue', goal: 'violet', note: 'slate' };

export default function MemoryScreen() {
  const { t } = useTranslation();
  const learner = useLearner();
  const memory = useMemory(learner.id);
  const [kind, setKind] = useState<MemoryKind>('preference');
  const [text, setText] = useState('');
  const items = memory.data ?? [];

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: qk.memory(learner.id) });
    scheduleSync(1500);
  };

  const toggle = async (enabled: boolean) => {
    await updateLearnerLocal(getDb(), learner.id, { memoryEnabled: enabled });
    await queryClient.invalidateQueries({ queryKey: ['learners'] });
    scheduleSync(1000);
  };

  const add = async () => {
    const parsed = memoryNoteSchema.safeParse(text);
    if (!parsed.success) return;
    await addMemory(getDb(), learner.id, kind, parsed.data, 'user');
    setText('');
    await refresh();
  };

  const clearAll = async () => {
    const ok = await confirmAsync({
      title: t('settings.memoryClearConfirm'),
      confirmLabel: t('settings.memoryClear'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await clearMemory(getDb(), learner.id);
    await refresh();
  };

  return (
    <Screen>
      <Text color="textSecondary">{t('settings.memoryDescription')}</Text>
      <Card>
        <ToggleRow label={t('settings.memoryEnabled')} value={learner.memoryEnabled} onValueChange={(v) => void toggle(v)} testID="memory-enabled" />
      </Card>

      <Card>
        <View style={styles.group}>
          <View style={styles.chips}>
            {KINDS.map((k) => (
              <Chip key={k} label={t(`settings.memoryKinds.${k}`)} selected={kind === k} role="radio" onPress={() => setKind(k)} />
            ))}
          </View>
          <TextField label={t(`settings.memoryKinds.${kind}`)} placeholder={t('settings.memoryAddPlaceholder')} value={text} onChangeText={setText} maxLength={280} onSubmitEditing={add} />
          <Button label={t('settings.memoryAdd')} icon="add" variant="secondary" disabled={!memoryNoteSchema.safeParse(text).success} onPress={add} testID="memory-add" />
        </View>
      </Card>

      <SectionHeader title={t('settings.memory')} action={items.length ? { label: t('settings.memoryClear'), onPress: () => void clearAll(), icon: 'trash-outline' } : undefined} />
      {items.length === 0 ? (
        <EmptyState icon="bulb-outline" title={t('settings.memoryEmpty')} />
      ) : (
        items.map((item) => (
          <Card key={item.id}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Pill label={t(`settings.memoryKinds.${item.kind}`)} tone={KIND_TONE[item.kind]} />
                <Text>{item.content}</Text>
                <Text variant="caption" color="textSecondary">
                  {t(`settings.memorySources.${item.source}`)}
                </Text>
              </View>
              <IconButton
                icon="trash-outline"
                accessibilityLabel={`${t('common.delete')} : ${item.content}`}
                onPress={() => void deleteMemory(getDb(), item.id).then(refresh)}
              />
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  flex: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
});
