import { router, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { expertForSubject, SCHOOL_LEVELS, SUBJECT_IDS, type SchoolLevel, type SubjectId } from '@shared/contracts';

import { AiAccessBanners } from '@/components/ai/AiAccessBanners';
import { SupportCard } from '@/components/ai/SupportCard';
import { RewardBanner } from '@/components/learning/RewardBanner';
import { Banner, Button, Card, Chip, Icon, IconBadge, SegmentedControl, Screen, Text, TextField } from '@/components/ui';
import { useToolAccess } from '@/hooks/useToolAccess';
import { confirmAsync } from '@/lib/dialogs';
import { useLearner } from '@/providers/SessionProvider';
import { callAi, isSupportCase } from '@/services/ai';
import { createCourseWithAgents, initialPipeline, type CourseResult, type PipelineState, type StepStatus } from '@/services/courseAgents';
import { AppError, userMessage } from '@/services/errors';
import { storeAiCourse, type Reward } from '@/services/learning';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

const LESSON_COUNTS = ['2', '3', '4', '5', '6'] as const;
const AGENTS = ['creator', 'exam', 'teacher'] as const;

function StepRow({ label, status, nested = false }: { label: string; status: StepStatus; nested?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icon =
    status === 'running' ? (
      <ActivityIndicator size="small" color={colors.primaryText} />
    ) : status === 'done' ? (
      <Icon name="checkmark-circle" size={22} tint={colors.success} />
    ) : status === 'error' ? (
      <Icon name="alert-circle" size={22} tint={colors.danger} />
    ) : (
      <Icon name="ellipse-outline" size={22} color="textMuted" />
    );
  const state = status === 'running' ? t('tools.working') : status === 'done' ? t('common.done') : status === 'error' ? t('errors.generic') : '';
  return (
    <View style={[styles.step, nested && styles.nested]} accessible accessibilityLabel={state ? `${label}, ${state}` : label}>
      <View style={styles.stepIcon}>{icon}</View>
      <Text variant={nested ? 'callout' : 'bodyStrong'} color={status === 'pending' ? 'textSecondary' : 'text'} style={styles.flex}>
        {label}
      </Text>
    </View>
  );
}

export default function CreateCourseScreen() {
  const { t } = useTranslation();
  const learner = useLearner();
  const navigation = useNavigation();
  const tool = useToolAccess([...AGENTS], 'course');
  const [topic, setTopic] = useState('');
  const [subjectId, setSubjectId] = useState<SubjectId | null>(null);
  const [level, setLevel] = useState<SchoolLevel>(learner.level);
  const [lessonCount, setLessonCount] = useState<(typeof LESSON_COUNTS)[number]>('3');
  const [running, setRunning] = useState(false);
  const [pipeline, setPipeline] = useState<PipelineState>(initialPipeline);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<(CourseResult & { reward: Reward }) | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Leaving while the agents work cancels the creation: ask first.
  usePreventRemove(running, ({ data }) => {
    void confirmAsync({ title: t('tools.leaveTitle'), message: t('tools.leaveMessage'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel'), destructive: true }).then(
      (ok) => {
        if (!ok) return;
        abortRef.current?.abort();
        navigation.dispatch(data.action);
      },
    );
  });

  const topicValid = topic.trim().length >= 2;

  const start = async () => {
    if (!topicValid || tool.blocked || running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    setResult(null);
    setPipeline(initialPipeline);
    try {
      const created = await createCourseWithAgents(
        { learnerId: learner.id, topic: topic.trim(), subjectId, level, lessonCount: Number(lessonCount) },
        { call: callAi, onProgress: setPipeline, signal: controller.signal },
      );
      const reward = await storeAiCourse(learner, created.course);
      setResult({ ...created, reward });
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setRunning(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError(null);
    setPipeline(initialPipeline);
    setTopic('');
  };

  const outline = pipeline.outline;
  const expert = outline ? t(`assistants.${expertForSubject(outline.subject_id)}.name`) : t('assistants.teacher.name');
  const lessonsStatus: StepStatus = pipeline.lessons.length === 0 ? 'pending' : pipeline.lessons.includes('error') ? 'error' : pipeline.lessons.every((s) => s === 'done') ? 'done' : pipeline.lessons.some((s) => s !== 'pending') ? 'running' : 'pending';
  const rejected = error instanceof AppError && error.code === 'course_rejected' ? (error.details as { review?: CourseResult['review'] } | undefined)?.review : undefined;
  const started = running || error !== null || result !== null;

  if (result) {
    return (
      <Screen
        footer={
          <View style={styles.footerButtons}>
            <Button label={t('tools.openCourse')} size="lg" icon="book-outline" fullWidth onPress={() => router.replace(`/course/${result.course.id}`)} testID="open-generated-course" />
            <Button label={t('tools.createAnother')} variant="secondary" fullWidth onPress={reset} />
          </View>
        }
      >
        <Card style={styles.center}>
          <IconBadge icon="checkmark-done" tone="green" size={64} />
          <Text variant="title2" align="center" accessibilityRole="header">
            {t('tools.courseReady')}
          </Text>
          <Text variant="bodyStrong" align="center">
            {result.course.title}
          </Text>
          <Text color="textSecondary" align="center">
            {result.course.summary}
          </Text>
        </Card>
        <RewardBanner reward={result.reward} />
        {result.review.pedagogy_notes.length > 0 ? (
          <Card>
            <Text variant="bodyStrong">{t('tools.reviewNotes')}</Text>
            {result.review.pedagogy_notes.map((note) => (
              <Text key={note} color="textSecondary" style={styles.note}>
                • {note}
              </Text>
            ))}
          </Card>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          label={running ? t('tools.working') : error ? t('common.retry') : t('tools.generate')}
          size="lg"
          icon="sparkles-outline"
          fullWidth
          loading={running}
          disabled={!topicValid || tool.blocked || running}
          onPress={() => void start()}
          testID="create-course-start"
        />
      }
    >
      <Text color="textSecondary">{t('tools.generateCourseSubtitle')}</Text>
      <AiAccessBanners access={tool.access} online={tool.online} configured={tool.configured} isGuest={tool.isGuest} />

      <TextField
        label={t('tools.topic')}
        placeholder={t('tools.topicPlaceholder')}
        value={topic}
        onChangeText={setTopic}
        maxLength={300}
        editable={!running}
        returnKeyType="done"
        testID="create-course-topic"
      />

      <Text variant="callout">{t('tools.subject')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="radiogroup">
        <Chip label={t('tools.subjectAuto')} role="radio" selected={subjectId === null} onPress={() => !running && setSubjectId(null)} />
        {SUBJECT_IDS.map((s) => (
          <Chip key={s} label={t(`subjects.${s}`)} role="radio" selected={subjectId === s} onPress={() => !running && setSubjectId(s)} />
        ))}
      </ScrollView>

      <Text variant="callout">{t('tools.level')}</Text>
      <View style={styles.wrap} accessibilityRole="radiogroup">
        {SCHOOL_LEVELS.map((l) => (
          <Chip key={l} label={t(`levels.${l}`)} role="radio" selected={level === l} onPress={() => !running && setLevel(l)} />
        ))}
      </View>

      <Text variant="callout">{t('tools.lessonCount')}</Text>
      <SegmentedControl
        accessibilityLabel={t('tools.lessonCount')}
        options={LESSON_COUNTS.map((n) => ({ value: n, label: n }))}
        value={lessonCount}
        onChange={(v) => !running && setLessonCount(v)}
      />

      {started ? (
        <Card testID="agents-progress">
          <StepRow label={t('tools.stepPlan')} status={pipeline.plan} />
          <StepRow label={t('tools.stepWrite', { expert })} status={lessonsStatus} />
          {outline?.lessons.map((l, i) => <StepRow key={`${i}-${l.title}`} nested label={l.title} status={pipeline.lessons[i] ?? 'pending'} />)}
          <StepRow label={t('tools.stepQuiz')} status={pipeline.quiz} />
          <StepRow label={t('tools.stepReview')} status={pipeline.review} />
          <StepRow label={t('tools.stepSave')} status={pipeline.save} />
          {running ? (
            <Text variant="caption" color="textSecondary" style={styles.hint}>
              {t('tools.durationHint')}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {error && isSupportCase(error) ? <SupportCard /> : null}
      {error && !isSupportCase(error) ? <Banner tone="danger" message={userMessage(error, t)} /> : null}
      {rejected ? (
        <Card variant="outline">
          <Text variant="bodyStrong">{t('tools.factualIssues')}</Text>
          {[...rejected.factual_issues.map((f) => `${f.problem} → ${f.fix}`), ...rejected.pedagogy_notes].map((line) => (
            <Text key={line} color="textSecondary" style={styles.note}>
              • {line}
            </Text>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 40 },
  nested: { paddingLeft: spacing.xl, minHeight: 32 },
  stepIcon: { width: 24, alignItems: 'center' },
  flex: { flex: 1 },
  hint: { marginTop: spacing.sm },
  center: { alignItems: 'center', gap: spacing.md },
  note: { marginTop: spacing.xs },
  footerButtons: { gap: spacing.sm },
});
