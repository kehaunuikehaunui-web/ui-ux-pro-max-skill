import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { subjectMeta } from '@/components/learning/subjects';
import { Banner, Button, Card, EmptyState, Icon, IconBadge, ListItem, Pill, ProgressBar, Screen, SectionHeader, Skeleton, Text } from '@/components/ui';
import { getDb } from '@/db/client';
import { removeDownload } from '@/db/content';
import { useCourse, useProgress, useQuestions } from '@/hooks/queries';
import { confirmAsync, notify } from '@/lib/dialogs';
import { useOnline } from '@/lib/network';
import { queryClient } from '@/lib/query';
import { useAppSession, useLearner } from '@/providers/SessionProvider';
import { downloadCourse } from '@/services/catalogue';
import { userMessage } from '@/services/errors';
import { createDeckFromCourse, createSheetFromCourse } from '@/services/revision';
import { radii, spacing } from '@/theme/tokens';

export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const learner = useLearner();
  const { isGuest } = useAppSession();
  const online = useOnline();
  const course = useCourse(id);
  const progress = useProgress(learner.id, id);
  const questions = useQuestions(id);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(userMessage(e, t));
    } finally {
      setBusy(null);
    }
  };

  if (course.isPending) {
    return (
      <Screen>
        <Skeleton height={120} radius={radii.lg} />
        <Skeleton height={240} radius={radii.lg} />
      </Screen>
    );
  }
  const c = course.data;
  if (!c) {
    return (
      <Screen>
        <EmptyState icon="alert-circle-outline" title={t('course.notFound')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </Screen>
    );
  }

  const meta = subjectMeta(c.subjectId);
  const done = new Set(progress.data?.completedLessons ?? []);
  const ratio = c.lessonCount > 0 ? done.size / c.lessonCount : 0;
  const nextLesson = c.lessons.find((l) => !done.has(l.id)) ?? c.lessons[0];
  const hasQuestions = (questions.data?.length ?? 0) > 0;

  const download = () =>
    run('download', async () => {
      await downloadCourse(c.id);
      notify(t('library.downloadedToast'));
    });

  const remove = async () => {
    const ok = await confirmAsync({ title: t('common.delete'), message: c.title, confirmLabel: t('common.delete'), cancelLabel: t('common.cancel'), destructive: true });
    if (!ok) return;
    await removeDownload(getDb(), c.id);
    await queryClient.invalidateQueries({ queryKey: ['course', c.id] });
    await queryClient.invalidateQueries({ queryKey: ['courses'] });
  };

  return (
    <Screen
      footer={
        c.downloaded && nextLesson ? (
          <Button
            label={done.size > 0 ? t('common.resume') : t('common.start')}
            size="lg"
            fullWidth
            icon="play"
            onPress={() => router.push(`/lesson/${nextLesson.id}`)}
            testID="course-start"
          />
        ) : null
      }
    >
      <Stack.Screen options={{ title: t(`subjects.${c.subjectId}` as 'subjects.maths') }} />
      <View style={styles.header}>
        <IconBadge icon={meta.icon} tone={meta.tone} size={56} />
        <Text variant="title1" accessibilityRole="header">
          {c.title}
        </Text>
        <Text color="textSecondary">{c.summary}</Text>
        <View style={styles.pills}>
          <Pill label={t(`levels.${c.level}` as 'levels.college')} icon="school-outline" tone="indigo" />
          <Pill label={t('course.ageRange', { min: c.ageMin, max: c.ageMax })} icon="people-outline" />
          <Pill label={t('common.minutes', { count: c.durationMinutes })} icon="time-outline" />
          <Pill
            label={c.source === 'official' ? t('course.official') : t('course.aiGenerated')}
            icon={c.source === 'official' ? 'shield-checkmark-outline' : 'sparkles'}
            tone={c.source === 'official' ? 'green' : 'violet'}
          />
        </View>
      </View>

      {error ? <Banner tone="danger" message={error} /> : null}

      {ratio > 0 ? (
        <Card>
          <Text variant="bodyStrong">{t('course.progress', { percent: Math.round(ratio * 100) })}</Text>
          <View style={styles.gap}>
            <ProgressBar value={ratio} accessibilityLabel={t('course.progress', { percent: Math.round(ratio * 100) })} />
          </View>
          {progress.data?.completedAt ? <Pill label={t('course.completedBadge')} icon="trophy" tone="amber" /> : null}
        </Card>
      ) : null}

      {!c.downloaded ? (
        <Card variant="muted">
          <Text>{online ? t('library.download') : t('errors.network')}</Text>
          <Button
            label={busy === 'download' ? t('library.downloading') : t('library.download')}
            icon="cloud-download-outline"
            loading={busy === 'download'}
            disabled={!online}
            onPress={download}
            style={styles.gap}
          />
        </Card>
      ) : (
        <>
          <SectionHeader title={t('course.lessons')} />
          <Card padding="none">
            {c.lessons.map((l, i) => (
              <ListItem
                key={l.id}
                title={`${i + 1}. ${l.title}`}
                subtitle={t('lesson.readingTime', { count: l.durationMinutes })}
                icon={done.has(l.id) ? 'checkmark-circle' : 'ellipse-outline'}
                tone={done.has(l.id) ? 'green' : 'slate'}
                onPress={() => router.push(`/lesson/${l.id}`)}
                testID={`lesson-item-${i}`}
              />
            ))}
          </Card>

          <SectionHeader title={t('quiz.title')} />
          {hasQuestions ? (
            <View style={styles.actions}>
              <Button
                label={t('course.startQuiz')}
                icon="help-circle-outline"
                onPress={() => router.push({ pathname: '/quiz/[courseId]', params: { courseId: c.id, mode: 'course' } })}
                testID="course-quiz"
              />
              <Button
                label={t('course.smartQuiz')}
                variant="soft"
                icon="bulb-outline"
                onPress={() => router.push({ pathname: '/quiz/[courseId]', params: { courseId: c.id, mode: 'smart' } })}
              />
              <Text variant="caption" color="textSecondary">
                {t('course.smartQuizHint')}
                {progress.data?.bestQuizPercent != null ? ` · ${t('quiz.resultsTitle')} : ${progress.data.bestQuizPercent} %` : ''}
              </Text>
            </View>
          ) : (
            <Text color="textSecondary">{t('quiz.noQuestions')}</Text>
          )}

          <SectionHeader title={t('tabs.revise')} />
          <View style={styles.actions}>
            <Button
              label={t('course.generateSheet')}
              variant="secondary"
              icon="document-text-outline"
              loading={busy === 'sheet'}
              onPress={() =>
                run('sheet', async () => {
                  const sheetId = await createSheetFromCourse(learner, c, t);
                  router.push(`/sheet/${sheetId}`);
                })
              }
            />
            {hasQuestions ? (
              <Button
                label={t('course.generateFlashcards')}
                variant="secondary"
                icon="layers-outline"
                loading={busy === 'cards'}
                onPress={() =>
                  run('cards', async () => {
                    const { deckId, count } = await createDeckFromCourse(learner, c, questions.data ?? [], t);
                    notify(t('course.cardsCreated', { count }));
                    router.push(`/deck/${deckId}`);
                  })
                }
              />
            ) : null}
            {!isGuest ? (
              <Button
                label={t('course.askAbout')}
                variant="ghost"
                icon="chatbubbles-outline"
                onPress={() => router.push({ pathname: '/chat/[assistant]', params: { assistant: 'teacher', courseId: c.id } })}
              />
            ) : null}
          </View>

          <View style={styles.footerLinks}>
            {!c.bundled && c.source === 'official' ? (
              <Button label={t('common.delete')} variant="ghost" size="sm" icon="trash-outline" onPress={remove} />
            ) : (
              <View style={styles.offline}>
                <Icon name="cloud-done-outline" size={16} color="textSecondary" />
                <Text variant="caption" color="textSecondary">
                  {c.bundled ? t('library.starter') : t('library.downloaded')}
                </Text>
              </View>
            )}
            {!isGuest ? (
              <Button
                label={t('course.report')}
                variant="ghost"
                size="sm"
                icon="flag-outline"
                onPress={() => router.push({ pathname: '/report', params: { targetType: 'course', targetId: c.id } })}
              />
            ) : null}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  gap: { marginTop: spacing.sm, marginBottom: spacing.sm },
  actions: { gap: spacing.sm },
  footerLinks: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  offline: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
