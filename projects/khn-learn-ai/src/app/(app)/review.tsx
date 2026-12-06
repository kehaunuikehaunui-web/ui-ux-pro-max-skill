import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { RewardBanner } from '@/components/learning/RewardBanner';
import { Button, Card, EmptyState, ProgressBar, Screen, Skeleton, Text } from '@/components/ui';
import { getDb } from '@/db/client';
import { listDueCards } from '@/db/revision';
import type { Flashcard } from '@/db/types';
import { reviewCard, type SrsGrade } from '@/domain/srs';
import { useLearner } from '@/providers/SessionProvider';
import { finishReviewSession, reviewCardWithReward, type Reward } from '@/services/learning';
import { radii, spacing } from '@/theme/tokens';

const GRADES: Array<{ grade: SrsGrade; variant: 'danger' | 'secondary' | 'primary' | 'accent' }> = [
  { grade: 'again', variant: 'danger' },
  { grade: 'hard', variant: 'secondary' },
  { grade: 'good', variant: 'primary' },
  { grade: 'easy', variant: 'accent' },
];

export default function ReviewScreen() {
  const { deckId } = useLocalSearchParams<{ deckId?: string }>();
  const { t } = useTranslation();
  const learner = useLearner();
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [xp, setXp] = useState(0);
  const [reviewed, setReviewed] = useState(0);
  const [reward, setReward] = useState<Reward | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listDueCards(getDb(), learner.id, { deckId, limit: 50 }).then(setCards);
  }, [learner.id, deckId]);

  const card = cards?.[index];
  const previews = useMemo(() => {
    if (!card) return null;
    const now = new Date();
    return Object.fromEntries(GRADES.map(({ grade }) => [grade, reviewCard(card, grade, now).intervalDays])) as Record<SrsGrade, number>;
  }, [card]);

  const when = (days: number) => (days === 0 ? t('time.justNow') : days === 1 ? t('time.tomorrow') : t('time.inDays', { count: days }));

  const grade = async (g: SrsGrade) => {
    if (!card || busy) return;
    setBusy(true);
    try {
      const res = await reviewCardWithReward(learner, card, g);
      const gained = xp + res.xp;
      setXp(gained);
      setReviewed((n) => n + 1);
      setRevealed(false);
      if (index + 1 >= (cards?.length ?? 0)) setReward(await finishReviewSession(learner, gained));
      setIndex(index + 1);
    } finally {
      setBusy(false);
    }
  };

  if (!cards) {
    return (
      <Screen>
        <Skeleton height={260} radius={radii.lg} />
      </Screen>
    );
  }
  if (cards.length === 0) {
    return (
      <Screen>
        <EmptyState icon="checkmark-done-circle-outline" title={t('revise.noDue')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </Screen>
    );
  }
  if (!card) {
    return (
      <Screen footer={<Button label={t('common.done')} size="lg" fullWidth onPress={() => router.back()} />}>
        <EmptyState icon="trophy-outline" title={t('revise.sessionDone')} description={t('revise.reviewed', { count: reviewed })} />
        {reward ? <RewardBanner reward={reward} /> : null}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        revealed ? (
          <View style={styles.grades}>
            {GRADES.map(({ grade: g, variant }) => (
              <View key={g} style={styles.gradeCol}>
                <Button label={t(`revise.${g}`)} variant={variant} onPress={() => grade(g)} disabled={busy} fullWidth testID={`grade-${g}`} />
                <Text variant="caption" color="textSecondary" align="center">
                  {previews ? when(previews[g]) : ''}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Button label={t('revise.showAnswer')} size="lg" fullWidth onPress={() => setRevealed(true)} testID="review-reveal" />
        )
      }
    >
      <Text variant="caption" color="textSecondary">
        {t('revise.cardOf', { current: index + 1, total: cards.length })}
      </Text>
      <ProgressBar value={index / cards.length} accessibilityLabel={t('revise.cardOf', { current: index + 1, total: cards.length })} />
      <Card style={styles.card}>
        <Text variant="title3" align="center">
          {card.front}
        </Text>
      </Card>
      {revealed ? (
        <Card variant="primarySoft" style={styles.card}>
          <Text align="center" color="onPrimarySoft" accessibilityLiveRegion="polite">
            {card.back}
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 160, justifyContent: 'center' },
  grades: { flexDirection: 'row', gap: spacing.xs },
  gradeCol: { flex: 1, gap: spacing.xxs },
});
