import type { Question } from '@shared/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Markdown, ProgressRing, Text } from '@/components/ui';
import { gradeOutOf20, type QuizResult } from '@/domain/quiz';
import { expectedAnswer } from '@/domain/revision-builders';
import type { Reward } from '@/services/learning';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

import { RewardBanner } from './RewardBanner';

type Props = {
  questions: Question[];
  result: QuizResult;
  reward: Reward;
  showGrade20?: boolean;
  onRetry?: () => void;
  onDone: () => void;
  onAiCorrection?: () => void;
};

export function QuizResults({ questions, result, reward, showGrade20, onRetry, onDone, onAiCorrection }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [showMistakes, setShowMistakes] = useState(false);
  const mistakes = result.outcomes.filter((o) => !o.correct).map((o) => questions.find((q) => q.id === o.questionId)).filter((q): q is Question => !!q);
  const message =
    result.percent === 100 ? t('quiz.perfect') : result.percent >= 75 ? t('quiz.good') : result.percent >= 50 ? t('quiz.average') : t('quiz.low');
  const color = result.percent >= 75 ? colors.success : result.percent >= 50 ? colors.accent : colors.danger;

  return (
    <View style={styles.container}>
      <Card style={styles.center}>
        <Text variant="title2" accessibilityRole="header">
          {t('quiz.resultsTitle')}
        </Text>
        <ProgressRing value={result.percent / 100} size={140} stroke={12} color={color} accessibilityLabel={`${result.percent} %`}>
          <Text variant="display">{result.percent}%</Text>
        </ProgressRing>
        <Text variant="bodyStrong">{t('quiz.score', { score: result.score, total: result.maxScore })}</Text>
        {showGrade20 ? <Text variant="title3">{t('exam.grade', { grade: gradeOutOf20(result.percent) })}</Text> : null}
        <Text align="center" color="textSecondary">
          {message}
        </Text>
      </Card>

      <RewardBanner reward={reward} />

      <View style={styles.actions}>
        {mistakes.length > 0 ? (
          <Button label={t('quiz.reviewMistakes')} variant="secondary" icon="eye-outline" onPress={() => setShowMistakes(!showMistakes)} fullWidth />
        ) : null}
        {mistakes.length > 0 && onAiCorrection ? <Button label={t('quiz.aiCorrection')} variant="soft" icon="sparkles-outline" onPress={onAiCorrection} fullWidth /> : null}
        {onRetry ? <Button label={t('quiz.retry')} variant="secondary" icon="refresh" onPress={onRetry} fullWidth /> : null}
        <Button label={t('common.done')} onPress={onDone} testID="quiz-done" fullWidth />
      </View>

      {showMistakes
        ? mistakes.map((q) => (
            <Card key={q.id} variant="outline">
              <Text variant="bodyStrong">{q.prompt}</Text>
              <Text color="success" style={styles.gap}>
                {t('quiz.expected', { answer: expectedAnswer(q, { true: t('quiz.trueLabel'), false: t('quiz.falseLabel') }) })}
              </Text>
              {q.explanation ? <Markdown source={q.explanation} compact /> : null}
            </Card>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.lg },
  center: { alignItems: 'center', gap: spacing.md },
  actions: { gap: spacing.sm },
  gap: { marginVertical: spacing.xs },
});
