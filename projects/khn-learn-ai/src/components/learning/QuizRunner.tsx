import type { Question } from '@shared/contracts';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Icon, Markdown, PressableScale, ProgressBar, Screen, Text, TextField } from '@/components/ui';
import { formatDuration } from '@/domain/dates';
import { emptyResponse, gradeQuestion, isAnswered, type QuizResponse } from '@/domain/quiz';
import { expectedAnswer } from '@/domain/revision-builders';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing, touchTarget } from '@/theme/tokens';

type Props = {
  questions: Question[];
  /** immediate: correction after each question; end: exam mode (graded at the end). */
  feedback: 'immediate' | 'end';
  timeLimitSeconds?: number;
  onFinish: (responses: Record<string, QuizResponse>, durationSeconds: number, reason: 'completed' | 'timeout') => void;
  onProgress?: (answered: number) => void;
  /** Asked before a voluntary submission (exam mode); resolve false to keep answering. */
  confirmFinish?: (answered: number, total: number) => Promise<boolean>;
};

export function QuizRunner({ questions, feedback, timeLimitSeconds, onFinish, onProgress, confirmFinish }: Props) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [responses, setResponses] = useState<Record<string, QuizResponse>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  // Set when the runner mounts; elapsed time is wall-clock based so a paused app does not stop the exam timer.
  const startedAt = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const finished = useRef(false);

  const q = questions[index];
  const response = responses[q.id] ?? emptyResponse(q);
  const isChecked = feedback === 'immediate' && checked[q.id];
  const grade = useMemo(() => (isChecked ? gradeQuestion(q, response) : null), [isChecked, q, response]);
  const last = index === questions.length - 1;
  const answeredCount = Object.values(responses).filter(isAnswered).length;

  const finish = (reason: 'completed' | 'timeout') => {
    if (finished.current) return;
    finished.current = true;
    onFinish(responses, Math.round((Date.now() - startedAt.current) / 1000), reason);
  };

  useEffect(() => onProgress?.(answeredCount), [answeredCount, onProgress]);

  // Exam timer.
  const remaining = timeLimitSeconds ? Math.max(0, timeLimitSeconds - elapsed) : null;
  const onTimeout = useEffectEvent(() => finish('timeout'));
  useEffect(() => {
    startedAt.current = Date.now();
    if (!timeLimitSeconds) return;
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt.current) / 1000);
      setElapsed(seconds);
      if (seconds >= timeLimitSeconds) {
        clearInterval(timer);
        onTimeout();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [timeLimitSeconds]);

  const setResponse = (r: QuizResponse) => {
    if (isChecked) return;
    setResponses((all) => ({ ...all, [q.id]: r }));
  };

  const primary = () => {
    if (feedback === 'immediate' && !isChecked) {
      setChecked((c) => ({ ...c, [q.id]: true }));
      return;
    }
    if (!last) setIndex(index + 1);
    else if (confirmFinish) void confirmFinish(answeredCount, questions.length).then((ok) => ok && finish('completed'));
    else finish('completed');
  };

  const primaryLabel =
    feedback === 'immediate' && !isChecked ? t('quiz.check') : last ? (feedback === 'end' ? t('exam.submit') : t('quiz.finish')) : t('quiz.next');

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {feedback === 'end' && index > 0 ? (
            <Button label={t('common.previous')} variant="secondary" onPress={() => setIndex(index - 1)} style={styles.flex} />
          ) : null}
          <Button
            label={primaryLabel}
            onPress={primary}
            disabled={feedback === 'immediate' && !isChecked && !isAnswered(response)}
            style={styles.flex}
            testID="quiz-primary"
          />
        </View>
      }
    >
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text variant="caption" color="textSecondary">
            {t('quiz.questionOf', { current: index + 1, total: questions.length })}
          </Text>
          {remaining !== null ? (
            <Text variant="bodyStrong" color={remaining < 60 ? 'danger' : 'text'} accessibilityLiveRegion={remaining < 60 ? 'polite' : 'none'}>
              {t('exam.timeLeft', { time: formatDuration(remaining) })}
            </Text>
          ) : null}
        </View>
        <ProgressBar value={(index + (isChecked ? 1 : 0)) / questions.length} accessibilityLabel={t('quiz.questionOf', { current: index + 1, total: questions.length })} />
      </View>

      <Text variant="title3" accessibilityRole="header">
        {q.prompt}
      </Text>

      <AnswerInput question={q} response={response} onChange={setResponse} locked={!!isChecked} showCorrection={!!isChecked} />

      {grade ? (
        <View style={styles.feedback} accessibilityLiveRegion="polite">
          <Banner
            tone={grade.correct ? 'success' : 'danger'}
            title={grade.correct ? undefined : t('quiz.incorrect')}
            message={grade.correct ? t('quiz.correct') : t('quiz.expected', { answer: expectedAnswer(q, { true: t('quiz.trueLabel'), false: t('quiz.falseLabel') }) })}
          />
          {q.explanation ? (
            <View style={styles.explanation}>
              <Text variant="bodyStrong">{t('quiz.explanation')}</Text>
              <Markdown source={q.explanation} compact />
            </View>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

function AnswerInput({
  question: q,
  response,
  onChange,
  locked,
  showCorrection,
}: {
  question: Question;
  response: QuizResponse;
  onChange: (r: QuizResponse) => void;
  locked: boolean;
  showCorrection: boolean;
}) {
  const { t } = useTranslation();
  const a = q.answer;
  if (response.kind === 'single_choice' || response.kind === 'multiple_choice') {
    const multi = response.kind === 'multiple_choice';
    const selected = (i: number) => (multi ? (response as { indices: number[] }).indices.includes(i) : (response as { index: number | null }).index === i);
    const isCorrect = (i: number) => (a.kind === 'single_choice' ? a.index === i : a.kind === 'multiple_choice' ? a.indices.includes(i) : false);
    return (
      <View style={styles.choices} accessibilityRole={multi ? undefined : 'radiogroup'}>
        {multi ? (
          <Text variant="caption" color="textSecondary">
            {t('quiz.multiHint')}
          </Text>
        ) : null}
        {q.choices.map((choice, i) => (
          <ChoiceRow
            key={`${i}-${choice}`}
            label={choice}
            multi={multi}
            selected={selected(i)}
            state={showCorrection ? (isCorrect(i) ? 'correct' : selected(i) ? 'wrong' : 'neutral') : 'neutral'}
            disabled={locked}
            onPress={() => {
              if (multi) {
                const current = (response as { indices: number[] }).indices;
                onChange({ kind: 'multiple_choice', indices: current.includes(i) ? current.filter((x) => x !== i) : [...current, i].sort() });
              } else onChange({ kind: 'single_choice', index: i });
            }}
            testID={`choice-${i}`}
          />
        ))}
      </View>
    );
  }
  if (response.kind === 'true_false') {
    return (
      <View style={styles.choices} accessibilityRole="radiogroup">
        {[true, false].map((value) => (
          <ChoiceRow
            key={String(value)}
            label={value ? t('quiz.trueLabel') : t('quiz.falseLabel')}
            selected={response.value === value}
            state={showCorrection && a.kind === 'true_false' ? (a.value === value ? 'correct' : response.value === value ? 'wrong' : 'neutral') : 'neutral'}
            disabled={locked}
            onPress={() => onChange({ kind: 'true_false', value })}
            testID={`choice-${value}`}
          />
        ))}
      </View>
    );
  }
  const numeric = response.kind === 'numeric';
  return (
    <TextField
      label={numeric ? t('quiz.typeNumber') : t('quiz.typeAnswer')}
      value={response.text}
      editable={!locked}
      onChangeText={(text) => onChange(numeric ? { kind: 'numeric', text } : { kind: 'short_text', text })}
      keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      testID="quiz-text"
    />
  );
}

function ChoiceRow({
  label,
  selected,
  multi,
  state,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  multi?: boolean;
  state: 'neutral' | 'correct' | 'wrong';
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const border = state === 'correct' ? colors.success : state === 'wrong' ? colors.danger : selected ? colors.primary : colors.border;
  const bg = state === 'correct' ? colors.successSoft : state === 'wrong' ? colors.dangerSoft : selected ? colors.primarySoft : colors.surface;
  const icon = state === 'correct' ? 'checkmark-circle' : state === 'wrong' ? 'close-circle' : multi ? (selected ? 'checkbox' : 'square-outline') : selected ? 'radio-button-on' : 'radio-button-off';
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      style={[styles.choice, { borderColor: border, backgroundColor: bg }]}
      testID={testID}
    >
      <Icon name={icon} size={22} tint={state === 'correct' ? colors.success : state === 'wrong' ? colors.danger : selected ? colors.primary : colors.textMuted} />
      <Text style={styles.flex}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  choices: { gap: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget + 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  feedback: { gap: spacing.md },
  explanation: { gap: spacing.xs },
  footer: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
