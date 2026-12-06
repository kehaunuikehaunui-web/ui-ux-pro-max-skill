import type { Question } from '@shared/contracts';
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { QuizResults } from '@/components/learning/QuizResults';
import { QuizRunner } from '@/components/learning/QuizRunner';
import { Banner, EmptyState, Screen, Skeleton } from '@/components/ui';
import { getDb } from '@/db/client';
import { getCourse, getQuestions } from '@/db/content';
import { listAttempts } from '@/db/learning';
import type { QuizMode } from '@/db/types';
import { buildHistory, smartOrder, type QuizResponse, type QuizResult } from '@/domain/quiz';
import { expectedAnswer } from '@/domain/revision-builders';
import { confirmAsync } from '@/lib/dialogs';
import { useAppSession, useLearner } from '@/providers/SessionProvider';
import { userMessage } from '@/services/errors';
import { finishQuiz, type Reward } from '@/services/learning';
import { radii } from '@/theme/tokens';

const SMART_QUIZ_SIZE = 10;

export default function QuizScreen() {
  const { courseId, lessonId, mode: modeParam } = useLocalSearchParams<{ courseId: string; lessonId?: string; mode?: string }>();
  const mode: QuizMode = modeParam === 'smart' ? 'smart' : modeParam === 'lesson' || lessonId ? 'lesson' : 'course';
  const { t } = useTranslation();
  const learner = useLearner();
  const { isGuest } = useAppSession();
  const navigation = useNavigation();
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [answered, setAnswered] = useState(0);
  const [outcome, setOutcome] = useState<{ result: QuizResult; reward: Reward } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const db = getDb();
      const course = await getCourse(db, courseId);
      let list = await getQuestions(db, courseId, mode === 'lesson' ? lessonId : undefined);
      if (mode === 'smart') {
        const attempts = await listAttempts(db, learner.id, { courseId, limit: 30 });
        list = smartOrder(list, buildHistory(attempts), SMART_QUIZ_SIZE);
      }
      if (!alive) return;
      setTitle(course?.title ?? null);
      setQuestions(list);
    })();
    return () => {
      alive = false;
    };
  }, [courseId, lessonId, mode, learner.id, round]);

  // Leaving in the middle of a quiz loses the answers: ask first.
  usePreventRemove(answered > 0 && !outcome, ({ data }) => {
    void confirmAsync({ title: t('quiz.leaveTitle'), message: t('quiz.leaveMessage'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel'), destructive: true }).then(
      (ok) => ok && navigation.dispatch(data.action),
    );
  });

  const onFinish = useCallback(
    async (responses: Record<string, QuizResponse>, durationSeconds: number) => {
      if (!questions) return;
      try {
        const { result, reward } = await finishQuiz(learner, { courseId, lessonId: lessonId ?? null, mode, title, questions, responses, durationSeconds });
        setOutcome({ result, reward });
      } catch (e) {
        setError(userMessage(e, t));
      }
    },
    [questions, learner, courseId, lessonId, mode, title, t],
  );

  if (!questions) {
    return (
      <Screen>
        <Skeleton height={28} />
        <Skeleton height={220} radius={radii.lg} />
      </Screen>
    );
  }
  if (questions.length === 0) {
    return (
      <Screen>
        <EmptyState icon="help-circle-outline" title={t('quiz.noQuestions')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </Screen>
    );
  }
  if (outcome) {
    const mistakes = outcome.result.outcomes.filter((o) => !o.correct).map((o) => questions.find((q) => q.id === o.questionId)).filter((q): q is Question => !!q);
    const correctionPrompt = mistakes
      .map((q, i) => `${i + 1}. ${q.prompt}\n→ ${expectedAnswer(q, { true: t('quiz.trueLabel'), false: t('quiz.falseLabel') })}`)
      .join('\n\n');
    return (
      <Screen>
        {error ? <Banner tone="danger" message={error} /> : null}
        <QuizResults
          questions={questions}
          result={outcome.result}
          reward={outcome.reward}
          onRetry={() => {
            setOutcome(null);
            setAnswered(0);
            setQuestions(null);
            setRound((r) => r + 1);
          }}
          onDone={() => router.back()}
          onAiCorrection={
            isGuest
              ? undefined
              : () => router.push({ pathname: '/chat/[assistant]', params: { assistant: 'exam', courseId, prefill: correctionPrompt } })
          }
        />
      </Screen>
    );
  }
  return <QuizRunner key={round} questions={questions} feedback="immediate" onFinish={onFinish} onProgress={setAnswered} />;
}
