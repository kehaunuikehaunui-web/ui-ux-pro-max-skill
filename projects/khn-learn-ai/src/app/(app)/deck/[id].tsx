import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Card, EmptyState, IconButton, Screen, SectionHeader, Skeleton, Text, TextField } from '@/components/ui';
import { getDb } from '@/db/client';
import { deleteCard, deleteDeck } from '@/db/revision';
import { fieldErrors, flashcardSchema } from '@/domain/validation';
import { useDeck } from '@/hooks/queries';
import { confirmAsync } from '@/lib/dialogs';
import { invalidateLearning, queryClient } from '@/lib/query';
import { useLearner } from '@/providers/SessionProvider';
import { addManualCard } from '@/services/decks';
import { scheduleSync } from '@/services/sync';
import { radii, spacing } from '@/theme/tokens';

export default function DeckScreen() {
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const { t } = useTranslation();
  const learner = useLearner();
  const deck = useDeck(id);
  const [adding, setAdding] = useState(add === '1');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const refresh = () => {
    invalidateLearning(learner.id);
    void queryClient.invalidateQueries({ queryKey: ['deck', id] });
  };

  const save = async () => {
    const parsed = flashcardSchema.safeParse({ front, back });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    await addManualCard(learner, id, parsed.data.front, parsed.data.back);
    setFront('');
    setBack('');
    refresh();
  };

  const removeCard = async (cardId: string) => {
    if (!(await confirmAsync({ title: t('revise.deleteCardConfirm'), confirmLabel: t('common.delete'), cancelLabel: t('common.cancel'), destructive: true }))) return;
    await deleteCard(getDb(), cardId);
    scheduleSync();
    refresh();
  };

  const removeDeck = async () => {
    if (!deck.data) return;
    if (!(await confirmAsync({ title: t('common.delete'), message: deck.data.deck.title, confirmLabel: t('common.delete'), cancelLabel: t('common.cancel'), destructive: true }))) return;
    await deleteDeck(getDb(), id);
    scheduleSync();
    invalidateLearning(learner.id);
    router.back();
  };

  if (deck.isPending) {
    return (
      <Screen>
        <Skeleton height={200} radius={radii.lg} />
      </Screen>
    );
  }
  if (!deck.data) {
    return (
      <Screen>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} />
      </Screen>
    );
  }
  const { cards } = deck.data;

  return (
    <Screen>
      <Stack.Screen options={{ title: deck.data.deck.title }} />
      <View style={styles.actions}>
        {cards.length > 0 ? (
          <Button label={t('revise.startReview')} icon="play" onPress={() => router.push({ pathname: '/review', params: { deckId: id } })} style={styles.flex} />
        ) : null}
        <Button label={t('revise.newCard')} variant="secondary" icon="add" onPress={() => setAdding(!adding)} style={styles.flex} />
      </View>

      {adding ? (
        <Card>
          <View style={styles.form}>
            <TextField label={t('revise.front')} value={front} onChangeText={setFront} multiline maxLength={500} error={errors.front ? t('common.required') : null} />
            <TextField label={t('revise.back')} value={back} onChangeText={setBack} multiline maxLength={1000} error={errors.back ? t('common.required') : null} />
            <Button label={t('common.add')} icon="checkmark" onPress={save} testID="deck-add-card" />
          </View>
        </Card>
      ) : null}

      <SectionHeader title={t('revise.totalCards', { count: cards.length })} />
      {cards.length === 0 ? <Banner tone="info" message={t('revise.noDue')} /> : null}
      {cards.map((c) => (
        <Card key={c.id} variant="outline" padding="md">
          <View style={styles.cardRow}>
            <View style={styles.flex}>
              <Text variant="bodyStrong">{c.front}</Text>
              <Text color="textSecondary" numberOfLines={3}>
                {c.back}
              </Text>
            </View>
            <IconButton icon="trash-outline" accessibilityLabel={t('common.delete')} onPress={() => removeCard(c.id)} />
          </View>
        </Card>
      ))}

      <Button label={t('common.delete')} variant="ghost" icon="trash-outline" onPress={removeDeck} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  flex: { flex: 1 },
  form: { gap: spacing.md },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
});
