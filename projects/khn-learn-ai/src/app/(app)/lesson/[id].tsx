import { useQuery } from '@tanstack/react-query';
import * as Speech from 'expo-speech';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { RewardBanner } from '@/components/learning/RewardBanner';
import { Banner, Button, Card, EmptyState, Icon, Markdown, Screen, Skeleton, Text } from '@/components/ui';
import { getDb } from '@/db/client';
import { getLesson } from '@/db/content';
import { touchLesson } from '@/db/learning';
import { useCourse, useProgress, useQuestions } from '@/hooks/queries';
import { markdownToPlainText } from '@/lib/markdown';
import { qk } from '@/lib/query';
import { useAppSession, useLearner } from '@/providers/SessionProvider';
import { userMessage } from '@/services/errors';
import { finishLesson, type Reward } from '@/services/learning';
import { radii, spacing } from '@/theme/tokens';

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const learner = useLearner();
  const { isGuest } = useAppSession();
  const lesson = useQuery({ queryKey: qk.lesson(id), queryFn: () => getLesson(getDb(), id) });
  const courseId = lesson.data?.courseId ?? '';
  const course = useCourse(courseId);
  const progress = useProgress(learner.id, courseId);
  const questions = useQuestions(courseId, id);
  const [speaking, setSpeaking] = useState(false);
  const [reward, setReward] = useState<(Reward & { courseCompleted: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Resume point (time spent is counted app-wide by useUsageTracker).
  useEffect(() => {
    if (!courseId) return;
    void touchLesson(getDb(), learner.id, courseId, id);
    return () => {
      void Speech.stop();
    };
  }, [courseId, id, learner.id]);

  const l = lesson.data;
  if (lesson.isPending) {
    return (
      <Screen>
        <Skeleton height={32} />
        <Skeleton height={320} radius={radii.lg} />
      </Screen>
    );
  }
  if (!l) {
    return (
      <Screen>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </Screen>
    );
  }

  const lessons = course.data?.lessons ?? [];
  const index = lessons.findIndex((x) => x.id === l.id);
  const next = index >= 0 ? lessons[index + 1] : undefined;
  const completed = progress.data?.completedLessons.includes(l.id) ?? false;

  const toggleSpeech = async () => {
    if (speaking) {
      await Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    Speech.speak(`${l.title}. ${markdownToPlainText(l.content)}`, {
      language: i18n.language === 'en' ? 'en-US' : 'fr-FR',
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const complete = async () => {
    if (!course.data) return;
    setSaving(true);
    setError(null);
    try {
      setReward(await finishLesson(learner, course.data, l.id));
    } catch (e) {
      setError(userMessage(e, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      footer={
        reward || completed ? (
          <View style={styles.footer}>
            {(questions.data?.length ?? 0) > 0 ? (
              <Button
                label={t('course.startQuiz')}
                variant="secondary"
                icon="help-circle-outline"
                style={styles.flex}
                onPress={() => router.push({ pathname: '/quiz/[courseId]', params: { courseId: l.courseId, lessonId: l.id, mode: 'lesson' } })}
              />
            ) : null}
            <Button
              label={next ? t('lesson.nextLesson') : t('lesson.backToCourse')}
              iconRight={next ? 'arrow-forward' : undefined}
              style={styles.flex}
              onPress={() => (next ? router.replace(`/lesson/${next.id}`) : router.back())}
              testID="lesson-next"
            />
          </View>
        ) : (
          <Button label={t('lesson.markComplete')} size="lg" fullWidth icon="checkmark-done" loading={saving} onPress={complete} testID="lesson-complete" />
        )
      }
    >
      <Stack.Screen options={{ title: course.data ? course.data.title : '' }} />
      <View style={styles.header}>
        <Text variant="caption" color="textSecondary">
          {index >= 0 ? `${index + 1} / ${lessons.length} · ` : ''}
          {t('lesson.readingTime', { count: l.durationMinutes })}
        </Text>
        <Text variant="title1" accessibilityRole="header">
          {l.title}
        </Text>
        <View style={styles.tools}>
          <Button
            label={speaking ? t('lesson.stopListening') : t('lesson.listen')}
            variant="soft"
            size="sm"
            icon={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
            onPress={toggleSpeech}
          />
          {!isGuest ? (
            <Button
              label={t('lesson.explainAgain')}
              variant="ghost"
              size="sm"
              icon="sparkles-outline"
              onPress={() => router.push({ pathname: '/chat/[assistant]', params: { assistant: 'teacher', courseId: l.courseId, lessonId: l.id } })}
            />
          ) : null}
        </View>
      </View>

      <Markdown source={l.content} />

      {l.keyPoints.length > 0 ? (
        <Card variant="primarySoft">
          <View style={styles.keyTitle}>
            <Icon name="bookmark" size={18} color="onPrimarySoft" />
            <Text variant="bodyStrong" color="onPrimarySoft">
              {t('lesson.keyPoints')}
            </Text>
          </View>
          {l.keyPoints.map((k) => (
            <Text key={k} color="onPrimarySoft" style={styles.point}>
              • {k}
            </Text>
          ))}
        </Card>
      ) : null}

      {error ? <Banner tone="danger" message={error} /> : null}
      {completed && !reward ? <Banner tone="success" message={t('lesson.completed')} /> : null}
      {reward ? <RewardBanner reward={reward} /> : null}
      {reward?.courseCompleted ? <Banner tone="success" icon="trophy" message={t('course.completedBadge')} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  keyTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  point: { marginTop: spacing.xs },
  footer: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
