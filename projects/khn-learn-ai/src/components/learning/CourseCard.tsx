import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Card, IconBadge, Pill, ProgressBar, Text } from '@/components/ui';
import type { CourseWithProgress } from '@/db/types';
import { spacing } from '@/theme/tokens';

import { subjectMeta } from './subjects';

type Props = { course: CourseWithProgress; onPress: () => void; compact?: boolean };

export function CourseCard({ course, onPress, compact }: Props) {
  const { t } = useTranslation();
  const meta = subjectMeta(course.subjectId);
  const progress = course.lessonCount > 0 ? course.completedLessons / course.lessonCount : 0;
  const subject = t(`subjects.${course.subjectId}` as 'subjects.maths');
  return (
    <Card
      onPress={onPress}
      style={compact ? styles.compact : undefined}
      accessibilityLabel={`${course.title}, ${subject}, ${t('course.lessons', { count: course.lessonCount })}, ${t('course.progress', { percent: Math.round(progress * 100) })}`}
      testID={`course-card-${course.id}`}
    >
      <View style={styles.row}>
        <IconBadge icon={meta.icon} tone={meta.tone} size={compact ? 40 : 48} />
        <View style={styles.texts}>
          <Text variant="caption" color="textSecondary" numberOfLines={1}>
            {subject} · {t(`levels.${course.level}` as 'levels.college')}
          </Text>
          <Text variant="bodyStrong" numberOfLines={2}>
            {course.title}
          </Text>
        </View>
      </View>
      {!compact ? (
        <Text variant="callout" color="textSecondary" numberOfLines={2} style={styles.summary}>
          {course.summary}
        </Text>
      ) : null}
      <View style={styles.meta}>
        <Pill label={t('course.lessons', { count: course.lessonCount })} icon="book-outline" />
        <Pill label={t('common.minutes', { count: course.durationMinutes })} icon="time-outline" />
        {course.source !== 'official' ? <Pill label={t('course.aiGenerated')} icon="sparkles" tone="violet" /> : null}
        {course.downloaded ? <Pill label={t('library.downloaded')} icon="cloud-done-outline" tone="green" /> : null}
      </View>
      {progress > 0 ? (
        <View style={styles.progress}>
          <ProgressBar value={progress} accessibilityLabel={t('course.progress', { percent: Math.round(progress * 100) })} />
          <Text variant="caption" color="textSecondary">
            {t('course.progress', { percent: Math.round(progress * 100) })}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  compact: { width: 280 },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  texts: { flex: 1, gap: spacing.xxs },
  summary: { marginTop: spacing.sm },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.md },
  progress: { marginTop: spacing.md, gap: spacing.xs },
});
