import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { SCHOOL_LEVELS, SUBJECT_IDS, type SchoolLevel, type SubjectId } from '@shared/contracts';

import { AiAccessBanners } from '@/components/ai/AiAccessBanners';
import { SupportCard } from '@/components/ai/SupportCard';
import { Banner, Button, Card, Chip, ListItem, SegmentedControl, Screen, SectionHeader, Text, TextField } from '@/components/ui';
import { gradeOutOf20 } from '@/domain/quiz';
import { useExamAttempts } from '@/hooks/queries';
import { useToolAccess } from '@/hooks/useToolAccess';
import { newId } from '@/lib/ids';
import { useLearner } from '@/providers/SessionProvider';
import { callAi, isSupportCase } from '@/services/ai';
import { AppError, userMessage } from '@/services/errors';
import { useExamStore, type MockExam } from '@/stores/exam';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

const DURATIONS = ['15', '30', '45', '60'] as const;
const COUNTS = ['6', '10', '15'] as const;

export default function ExamSetupScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const learner = useLearner();
  const tool = useToolAccess(['exam']);
  const history = useExamAttempts(learner.id);
  const pending = useExamStore((s) => (s.current && s.current.learnerId === learner.id && !s.current.started ? s.current : null));
  const setCurrent = useExamStore((s) => s.setCurrent);
  const [subjectId, setSubjectId] = useState<SubjectId>('maths');
  const [level, setLevel] = useState<SchoolLevel>(learner.level);
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>('30');
  const [count, setCount] = useState<(typeof COUNTS)[number]>('10');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openExam = (id: string) => router.push({ pathname: '/exam/session', params: { id } });

  const generate = async () => {
    if (tool.blocked || running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      const res = await callAi<'exam.generate'>(
        {
          action: 'exam.generate',
          learnerId: learner.id,
          subjectId,
          level,
          topic: topic.trim() || undefined,
          durationMinutes: Number(duration),
          questionCount: Number(count),
        },
        { signal: controller.signal },
      );
      if (res.items.length === 0) throw new AppError('invalid_output');
      const exam: MockExam = { id: newId(), learnerId: learner.id, subjectId, level, ...res, started: false };
      setCurrent(exam);
      openExam(exam.id);
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setRunning(false);
    }
  };

  const attempts = history.data ?? [];

  return (
    <Screen
      footer={
        <Button
          label={running ? t('exam.generating') : t('exam.generate')}
          size="lg"
          icon="sparkles-outline"
          fullWidth
          loading={running}
          disabled={tool.blocked || running}
          onPress={() => void generate()}
          testID="exam-generate"
        />
      }
    >
      <Text color="textSecondary">{t('exam.subtitle')}</Text>
      <AiAccessBanners access={tool.access} online={tool.online} configured={tool.configured} isGuest={tool.isGuest} />

      {pending ? (
        <Card variant="primarySoft" testID="exam-pending">
          <Text variant="bodyStrong">{t('exam.ready')}</Text>
          <Text>{pending.title}</Text>
          <Text variant="caption" color="textSecondary" style={styles.spaced}>
            {t('exam.summaryLine', { count: pending.items.length, minutes: pending.durationMinutes })}
          </Text>
          <Button label={t('exam.start')} icon="play" onPress={() => openExam(pending.id)} style={styles.spaced} />
        </Card>
      ) : null}

      <Text variant="callout">{t('exam.subject')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="radiogroup">
        {SUBJECT_IDS.map((s) => (
          <Chip key={s} label={t(`subjects.${s}`)} role="radio" selected={subjectId === s} onPress={() => !running && setSubjectId(s)} testID={`exam-subject-${s}`} />
        ))}
      </ScrollView>

      <Text variant="callout">{t('exam.level')}</Text>
      <View style={styles.wrap} accessibilityRole="radiogroup">
        {SCHOOL_LEVELS.map((l) => (
          <Chip key={l} label={t(`levels.${l}`)} role="radio" selected={level === l} onPress={() => !running && setLevel(l)} />
        ))}
      </View>

      <TextField
        label={t('exam.topic')}
        placeholder={t('exam.topicPlaceholder')}
        value={topic}
        onChangeText={setTopic}
        maxLength={300}
        editable={!running}
        returnKeyType="done"
        testID="exam-topic"
      />

      <Text variant="callout">{t('exam.duration')}</Text>
      <SegmentedControl
        accessibilityLabel={t('exam.duration')}
        options={DURATIONS.map((d) => ({ value: d, label: t('common.minutes', { count: Number(d) }) }))}
        value={duration}
        onChange={(v) => !running && setDuration(v)}
      />

      <Text variant="callout">{t('exam.questionCount')}</Text>
      <SegmentedControl
        accessibilityLabel={t('exam.questionCount')}
        options={COUNTS.map((c) => ({ value: c, label: c }))}
        value={count}
        onChange={(v) => !running && setCount(v)}
      />

      {running ? (
        <Card variant="primarySoft">
          <View style={styles.row} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.primaryText} />
            <Text style={styles.flex}>{t('exam.generating')}</Text>
          </View>
        </Card>
      ) : null}
      {error && isSupportCase(error) ? <SupportCard /> : null}
      {error && !isSupportCase(error) ? <Banner tone="danger" message={userMessage(error, t)} /> : null}

      <SectionHeader title={t('exam.history')} />
      {attempts.length === 0 ? (
        <Text color="textSecondary">{t('exam.noHistory')}</Text>
      ) : (
        <Card padding="none">
          {attempts.map((a) => (
            <ListItem
              key={a.id}
              title={a.title ?? t('exam.title')}
              subtitle={`${new Date(a.completedAt).toLocaleDateString(i18n.language)} · ${t('exam.grade', { grade: gradeOutOf20(a.percent) })}`}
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
  flex: { flex: 1 },
  chips: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  spaced: { marginTop: spacing.sm },
});
