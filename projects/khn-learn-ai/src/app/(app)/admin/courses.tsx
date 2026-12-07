import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { SUBJECT_IDS, type SubjectId } from '@shared/contracts';

import { AdminUnavailable } from '@/components/admin/AdminUnavailable';
import { Banner, Button, Card, SegmentedControl, Screen, Skeleton, Text } from '@/components/ui';
import { useAdminAccess, useAdminMutation, useOfficialCourses } from '@/hooks/admin';
import { confirmAsync } from '@/lib/dialogs';
import { setCourseStatus, type AdminCourse, type CourseStatus } from '@/services/admin';
import { refreshCatalogue } from '@/services/catalogue';
import { userMessage } from '@/services/errors';
import { radii, spacing } from '@/theme/tokens';

const STATUSES: CourseStatus[] = ['draft', 'published', 'archived'];
const LEVELS = ['primaire', 'college', 'lycee', 'superieur', 'adulte'] as const;

const isSubject = (id: string): id is SubjectId => (SUBJECT_IDS as readonly string[]).includes(id);
const isLevel = (id: string): id is (typeof LEVELS)[number] => (LEVELS as readonly string[]).includes(id);

export default function AdminCoursesScreen() {
  const { t, i18n } = useTranslation();
  const access = useAdminAccess('courses');
  const [status, setStatus] = useState<CourseStatus>('draft');
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const courses = useOfficialCourses(status, access.ready);
  const mutation = useAdminMutation(({ id, next }: { id: string; next: CourseStatus }) => setCourseStatus(id, next), ['courses']);

  if (!access.ready) return <AdminUnavailable allowed={access.allowed} online={access.online} />;

  const change = async (course: AdminCourse, next: CourseStatus) => {
    const message =
      next === 'published'
        ? t('admin.confirmPublish', { title: course.title })
        : next === 'draft'
          ? t('admin.confirmUnpublish', { title: course.title })
          : t('admin.confirmArchive', { title: course.title });
    const label = next === 'published' ? t('admin.publish') : next === 'draft' ? t('admin.unpublish') : t('admin.archive');
    const ok = await confirmAsync({ title: label, message, confirmLabel: label, cancelLabel: t('common.cancel'), destructive: next !== 'published' });
    if (!ok) return;
    setNotice(null);
    mutation.mutate(
      { id: course.id, next },
      {
        onSuccess: () => {
          setNotice({ tone: 'success', message: t('admin.statusChanged') });
          // This device's catalogue follows right away; others on their next refresh.
          void refreshCatalogue().catch(() => undefined);
        },
        onError: (e) => setNotice({ tone: 'danger', message: userMessage(e, t) }),
      },
    );
  };

  const actionsFor = (c: AdminCourse) => {
    const busy = mutation.isPending && mutation.variables?.id === c.id;
    const targets: CourseStatus[] = c.status === 'draft' ? ['published', 'archived'] : c.status === 'published' ? ['draft', 'archived'] : ['published', 'draft'];
    return targets.map((next) => (
      <Button
        key={next}
        label={next === 'published' ? t('admin.publish') : next === 'draft' ? t('admin.unpublish') : t('admin.archive')}
        size="sm"
        variant={next === 'published' ? 'primary' : next === 'archived' ? 'danger' : 'secondary'}
        icon={next === 'published' ? 'cloud-upload-outline' : next === 'archived' ? 'archive-outline' : 'eye-off-outline'}
        loading={busy && mutation.variables?.next === next}
        disabled={mutation.isPending}
        onPress={() => void change(c, next)}
        testID={`admin-course-${c.id}-${next}`}
      />
    ));
  };

  const list = courses.data ?? [];

  return (
    <Screen>
      <Text color="textSecondary">{t('admin.coursesHint')}</Text>
      <SegmentedControl
        accessibilityLabel={t('admin.courses')}
        options={STATUSES.map((s) => ({ value: s, label: t(`admin.status.${s}`) }))}
        value={status}
        onChange={setStatus}
      />
      {notice ? <Banner tone={notice.tone} message={notice.message} action={{ label: t('common.close'), onPress: () => setNotice(null) }} /> : null}
      {courses.error ? <Banner tone="danger" message={userMessage(courses.error, t)} /> : null}

      {courses.isLoading ? (
        <Skeleton height={200} radius={radii.lg} />
      ) : list.length === 0 ? (
        <Text color="textSecondary">{t('admin.noCourses')}</Text>
      ) : (
        list.map((c) => (
          <Card key={c.id} testID={`admin-course-${c.id}`}>
            <Text variant="bodyStrong">{c.title}</Text>
            <Text variant="caption" color="textSecondary" style={styles.meta}>
              {[
                isSubject(c.subjectId) ? t(`subjects.${c.subjectId}`) : c.subjectId,
                isLevel(c.level) ? t(`levels.${c.level}`) : c.level,
                t('admin.version', { version: c.version }),
                new Date(c.updatedAt).toLocaleDateString(i18n.language),
              ].join(' · ')}
            </Text>
            <View style={styles.actions}>{actionsFor(c)}</View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { marginTop: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
});
