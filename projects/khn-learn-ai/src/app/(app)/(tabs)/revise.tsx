import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { subjectMeta } from '@/components/learning/subjects';
import { Button, Card, EmptyState, IconBadge, ListItem, Screen, SectionHeader, Text } from '@/components/ui';
import { useAttempts, useDecks, useDueCards, useSheets } from '@/hooks/queries';
import { useLearner } from '@/providers/SessionProvider';
import { ensurePersonalDeck } from '@/services/decks';
import { spacing } from '@/theme/tokens';

export default function ReviseScreen() {
  const { t, i18n } = useTranslation();
  const learner = useLearner();
  const decks = useDecks(learner.id);
  const due = useDueCards(learner.id);
  const sheets = useSheets(learner.id);
  const attempts = useAttempts(learner.id);
  const exams = (attempts.data ?? []).filter((a) => a.mode === 'exam').slice(0, 5);
  const dueCount = due.data?.length ?? 0;
  const totalCards = (decks.data ?? []).reduce((n, d) => n + (d.cardCount ?? 0), 0);

  const newCard = async () => {
    const deckId = await ensurePersonalDeck(learner, t('revise.flashcards'));
    router.push({ pathname: '/deck/[id]', params: { id: deckId, add: '1' } });
  };

  return (
    <Screen insetTop>
      <Text variant="title1" accessibilityRole="header">
        {t('revise.title')}
      </Text>

      <Card variant="primarySoft">
        <View style={styles.row}>
          <IconBadge icon="layers" tone="amber" size={52} />
          <View style={styles.flex}>
            <Text variant="title3" color="onPrimarySoft">
              {t('revise.flashcards')}
            </Text>
            <Text color="onPrimarySoft">{dueCount > 0 ? t('revise.dueNow', { count: dueCount }) : t('revise.noDue')}</Text>
            <Text variant="caption" color="onPrimarySoft">
              {t('revise.totalCards', { count: totalCards })}
            </Text>
          </View>
        </View>
        <View style={styles.actions}>
          {dueCount > 0 ? <Button label={t('revise.startReview')} icon="play" onPress={() => router.push('/review')} style={styles.flex} testID="revise-start" /> : null}
          <Button label={t('revise.newCard')} variant="secondary" icon="add" onPress={newCard} style={styles.flex} />
        </View>
      </Card>

      {(decks.data ?? []).length > 0 ? (
        <Card padding="none">
          {(decks.data ?? []).map((d) => {
            const meta = subjectMeta(d.subjectId ?? '');
            return (
              <ListItem
                key={d.id}
                title={d.title}
                subtitle={`${t('revise.totalCards', { count: d.cardCount ?? 0 })}${d.dueCount ? ` · ${t('revise.dueNow', { count: d.dueCount })}` : ''}`}
                icon={d.source === 'user' ? 'create-outline' : meta.icon}
                tone={d.source === 'user' ? 'indigo' : meta.tone}
                onPress={() => router.push(`/deck/${d.id}`)}
              />
            );
          })}
        </Card>
      ) : null}

      <SectionHeader title={t('revise.sheets')} />
      {(sheets.data ?? []).length === 0 ? (
        <EmptyState icon="document-text-outline" title={t('revise.noSheets')} />
      ) : (
        <Card padding="none">
          {(sheets.data ?? []).map((s) => (
            <ListItem
              key={s.id}
              title={s.title}
              subtitle={new Date(s.updatedAt).toLocaleDateString(i18n.language)}
              icon={s.source === 'ai' ? 'sparkles-outline' : 'document-text-outline'}
              tone={s.source === 'ai' ? 'violet' : 'teal'}
              onPress={() => router.push(`/sheet/${s.id}`)}
            />
          ))}
        </Card>
      )}

      <SectionHeader title={t('revise.exams')} action={{ label: t('exam.title'), onPress: () => router.push('/exam'), icon: 'arrow-forward' }} />
      {exams.length === 0 ? (
        <Text color="textSecondary">{t('exam.noHistory')}</Text>
      ) : (
        <Card padding="none">
          {exams.map((a) => (
            <ListItem
              key={a.id}
              title={a.title ?? t('exam.title')}
              subtitle={`${new Date(a.completedAt).toLocaleDateString(i18n.language)} · ${a.percent} %`}
              icon="timer-outline"
              tone="orange"
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, flexWrap: 'wrap' },
});
