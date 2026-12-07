import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { ExamCorrectionOutput } from '@shared/contracts';

import { AiAccessBanners } from '@/components/ai/AiAccessBanners';
import { SupportCard } from '@/components/ai/SupportCard';
import { QuizResults } from '@/components/learning/QuizResults';
import { QuizRunner } from '@/components/learning/QuizRunner';
import { Banner, Button, Card, EmptyState, Icon, IconBadge, Markdown, Screen, Skeleton, Text } from '@/components/ui';
import { computeQuizResult, gradeOutOf20, type QuizResponse, type QuizResult } from '@/domain/quiz';
import { expectedAnswer, responseText } from '@/domain/revision-builders';
import { useToolAccess } from '@/hooks/useToolAccess';
import { confirmAsync } from '@/lib/dialogs';
import { useLearner } from '@/providers/SessionProvider';
import { callAi, isSupportCase } from '@/services/ai';
import { userMessage } from '@/services/errors';
import { finishQuiz, type Reward } from '@/services/learning';
import { examWeights, useExamStore, type MockExam } from '@/stores/exam';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

type Phase = 'intro' | 'running' | 'done';
type Outcome = { result: QuizResult; reward: Reward; responses: Record<string, QuizResponse>; timedOut: boolean };

const NO_REWARD: Reward = { xp: 0, badges: [], goalReached: false };

export default function ExamSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const learner = useLearner();
  const navigation = useNavigation();
  const exam = useExamStore((s) => (s.current && s.current.id === id && s.current.learnerId === learner.id ? s.current : null));
  const markStarted = useExamStore((s) => s.markStarted);
  // An exam already started (then left) cannot be resumed: the timer would be meaningless.
  const [phase, setPhase] = useState<Phase>('intro');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);
  const questions = useMemo(() => exam?.items.map((item) => item.question) ?? [], [exam]);

  // Leaving during the exam abandons it (not graded): ask first.
  usePreventRemove(phase === 'running', ({ data }) => {
    void confirmAsync({ title: t('exam.leaveTitle'), message: t('exam.leaveMessage'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel'), destructive: true }).then(
      (ok) => ok && navigation.dispatch(data.action),
    );
  });

  if (!exam || (exam.started && phase === 'intro')) {
    return (
      <Screen>
        <EmptyState icon="timer-outline" title={t('exam.notFound')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </Screen>
    );
  }

  const start = () => {
    markStarted(exam.id);
    setPhase('running');
  };

  const onFinish = async (responses: Record<string, QuizResponse>, durationSeconds: number, reason: 'completed' | 'timeout') => {
    setPhase('done');
    const timedOut = reason === 'timeout';
    const weights = examWeights(exam);
    try {
      const { result, reward } = await finishQuiz(learner, { courseId: null, mode: 'exam', title: exam.title, questions, responses, durationSeconds, weights });
      setOutcome({ result, reward, responses, timedOut });
    } catch (e) {
      // The copy is still graded on the device; only saving the attempt failed.
      setSaveError(e);
      setOutcome({ result: computeQuizResult(questions, responses, weights), reward: NO_REWARD, responses, timedOut });
    }
  };

  const confirmSubmit = (answered: number, total: number) =>
    answered < total
      ? confirmAsync({ title: t('exam.submit'), message: t('exam.confirmSubmit'), confirmLabel: t('exam.submit'), cancelLabel: t('common.cancel') })
      : Promise.resolve(true);

  if (phase === 'intro') {
    return (
      <Screen footer={<Button label={t('exam.start')} size="lg" icon="play" fullWidth onPress={start} testID="exam-start" />}>
        <Card style={styles.center}>
          <IconBadge icon="timer-outline" tone="orange" size={64} />
          <Text variant="title2" align="center" accessibilityRole="header">
            {exam.title}
          </Text>
          <Text color="textSecondary" align="center">
            {t('exam.summaryLine', { count: exam.items.length, minutes: exam.durationMinutes })}
          </Text>
        </Card>
        {exam.instructions.trim() ? (
          <Card>
            <Text variant="bodyStrong" accessibilityRole="header">
              {t('exam.instructions')}
            </Text>
            <Markdown source={exam.instructions} />
          </Card>
        ) : null}
      </Screen>
    );
  }

  if (phase === 'running') {
    return <QuizRunner questions={questions} feedback="end" timeLimitSeconds={exam.durationMinutes * 60} onFinish={(r, d, reason) => void onFinish(r, d, reason)} confirmFinish={confirmSubmit} />;
  }

  if (!outcome) {
    return (
      <Screen>
        <Skeleton height={28} />
        <Skeleton height={220} radius={radii.lg} />
      </Screen>
    );
  }

  return (
    <Screen>
      {outcome.timedOut ? <Banner tone="warning" message={t('exam.timeUp')} /> : null}
      {saveError ? <Banner tone="danger" message={userMessage(saveError, t)} /> : null}
      <QuizResults questions={questions} result={outcome.result} reward={outcome.reward} showGrade20 onDone={() => router.back()} />
      <ExamFeedback exam={exam} responses={outcome.responses} result={outcome.result} />
    </Screen>
  );
}

/** Detailed correction written by AI EXAM once the grade is known (the grade itself is computed on the device). */
function ExamFeedback({ exam, responses, result }: { exam: MockExam; responses: Record<string, QuizResponse>; result: QuizResult }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const learner = useLearner();
  const tool = useToolAccess(['exam']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [correction, setCorrection] = useState<ExamCorrectionOutput | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const labels = { true: t('quiz.trueLabel'), false: t('quiz.falseLabel') };
  const correctById = new Map(result.outcomes.map((o) => [o.questionId, o.correct]));
  const rows = exam.items.map(({ question, points }) => ({
    question,
    points,
    answer: responseText(question, responses[question.id], labels),
    correct: correctById.get(question.id) ?? false,
  }));

  const request = async () => {
    if (tool.blocked || loading) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await callAi<'exam.correct'>(
        {
          action: 'exam.correct',
          learnerId: learner.id,
          title: (exam.title.trim() || t('exam.title')).slice(0, 200),
          grade20: gradeOutOf20(result.percent),
          items: rows.slice(0, 30).map((row) => ({
            question: row.question.prompt.slice(0, 2000),
            expected: expectedAnswer(row.question, labels).slice(0, 2000),
            answer: row.answer.slice(0, 2000),
            correct: row.correct,
            points: Math.min(20, Math.max(0, row.points)),
          })),
        },
        { signal: controller.signal },
      );
      setCorrection(res.correction);
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
    }
  };

  if (!correction) {
    return (
      <Card testID="exam-feedback">
        <Text variant="bodyStrong" accessibilityRole="header">
          {t('exam.aiFeedback')}
        </Text>
        <View style={styles.block}>
          <AiAccessBanners access={tool.access} online={tool.online} configured={tool.configured} isGuest={tool.isGuest} />
          {error && isSupportCase(error) ? <SupportCard /> : null}
          {error && !isSupportCase(error) ? <Banner tone="danger" message={userMessage(error, t)} /> : null}
          {loading ? (
            <View style={styles.row} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.primaryText} />
              <Text style={styles.flex}>{t('tools.working')}</Text>
            </View>
          ) : (
            <Button
              label={error ? t('common.retry') : t('exam.getFeedback')}
              variant="soft"
              icon="sparkles-outline"
              disabled={tool.blocked}
              onPress={() => void request()}
              testID="exam-get-feedback"
            />
          )}
        </View>
      </Card>
    );
  }

  const feedbackByIndex = new Map(correction.items.map((item) => [item.question_index, item.feedback]));
  return (
    <>
      <Card testID="exam-feedback">
        <Text variant="bodyStrong" accessibilityRole="header">
          {t('exam.overall')}
        </Text>
        <Text style={styles.block}>{correction.overall_feedback}</Text>
      </Card>

      <Card padding="none">
        {rows.map((row, i) => {
          const feedback = feedbackByIndex.get(i);
          return (
            <View key={row.question.id} style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
              <View style={styles.row}>
                <Icon
                  name={row.correct ? 'checkmark-circle' : 'close-circle'}
                  size={22}
                  tint={row.correct ? colors.success : colors.danger}
                  accessibilityLabel={row.correct ? t('quiz.correct') : t('quiz.incorrect')}
                />
                <Text variant="caption" color="textSecondary" style={styles.flex}>
                  {t('exam.question', { n: i + 1 })}
                </Text>
              </View>
              <Text variant="bodyStrong">{row.question.prompt}</Text>
              <Text color="textSecondary">{t('exam.yourAnswer', { answer: row.answer || t('exam.noAnswer') })}</Text>
              {!row.correct ? (
                <Text color="textSecondary">{t('quiz.expected', { answer: expectedAnswer(row.question, labels) })}</Text>
              ) : null}
              {feedback ? <Markdown source={feedback} compact /> : null}
            </View>
          );
        })}
      </Card>

      {correction.advice.length > 0 ? (
        <Card>
          <Text variant="bodyStrong" accessibilityRole="header">
            {t('exam.advice')}
          </Text>
          {correction.advice.map((advice) => (
            <View key={advice} style={[styles.row, styles.adviceRow]}>
              <Icon name="bulb-outline" size={18} tint={colors.accent} />
              <Text style={styles.flex}>{advice}</Text>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', gap: spacing.md },
  block: { marginTop: spacing.sm, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  item: { padding: spacing.lg, gap: spacing.xs },
  adviceRow: { alignItems: 'flex-start', marginTop: spacing.sm },
});
