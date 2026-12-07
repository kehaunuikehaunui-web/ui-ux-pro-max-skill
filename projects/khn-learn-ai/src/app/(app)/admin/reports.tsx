import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AdminUnavailable } from '@/components/admin/AdminUnavailable';
import { Banner, Button, Card, Pill, SegmentedControl, Screen, Skeleton, Text } from '@/components/ui';
import { useAdminAccess, useAdminMutation, useReports } from '@/hooks/admin';
import { confirmAsync } from '@/lib/dialogs';
import { setCourseStatus, setReportStatus, type AdminReport, type ReportStatus } from '@/services/admin';
import { userMessage } from '@/services/errors';
import { radii, spacing } from '@/theme/tokens';

const STATUSES: ReportStatus[] = ['open', 'reviewed', 'dismissed'];
const REASON_TONE = { incorrect: 'amber', inappropriate: 'orange', harmful: 'red', other: 'slate' } as const;

export default function AdminReportsScreen() {
  const { t, i18n } = useTranslation();
  const access = useAdminAccess('reports');
  const [status, setStatus] = useState<ReportStatus>('open');
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const reports = useReports(status, access.ready);
  const resolve = useAdminMutation(({ id, next }: { id: string; next: ReportStatus }) => setReportStatus(id, next), ['reports']);
  const archive = useAdminMutation((courseId: string) => setCourseStatus(courseId, 'archived'), ['reports', 'courses']);

  if (!access.ready) return <AdminUnavailable allowed={access.allowed} online={access.online} />;

  const feedback = {
    onSuccess: () => setNotice({ tone: 'success', message: t('admin.reportUpdated') }),
    onError: (e: unknown) => setNotice({ tone: 'danger', message: userMessage(e, t) }),
  };

  const archiveCourse = async (report: AdminReport) => {
    if (!report.course) return;
    const ok = await confirmAsync({
      title: t('admin.archiveCourse'),
      message: t('admin.confirmArchive', { title: report.course.title }),
      confirmLabel: t('admin.archive'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (ok) archive.mutate(report.course.id, feedback);
  };

  const busy = resolve.isPending || archive.isPending;
  const list = reports.data ?? [];

  return (
    <Screen>
      <SegmentedControl
        accessibilityLabel={t('admin.reports')}
        options={STATUSES.map((s) => ({ value: s, label: t(`admin.reportStatus.${s}`) }))}
        value={status}
        onChange={setStatus}
      />
      {notice ? <Banner tone={notice.tone} message={notice.message} action={{ label: t('common.close'), onPress: () => setNotice(null) }} /> : null}
      {reports.error ? <Banner tone="danger" message={userMessage(reports.error, t)} /> : null}

      {reports.isLoading ? (
        <Skeleton height={200} radius={radii.lg} />
      ) : list.length === 0 ? (
        <Text color="textSecondary">{status === 'open' ? t('admin.noReports') : t('admin.noReportsInStatus')}</Text>
      ) : (
        list.map((r) => (
          <Card key={r.id} testID={`admin-report-${r.id}`}>
            <View style={styles.header}>
              <Pill label={t(`report.reasons.${r.reason}`)} tone={REASON_TONE[r.reason] ?? 'slate'} icon="flag-outline" />
              <Text variant="caption" color="textSecondary" style={styles.flex}>
                {t(`admin.targetTypes.${r.targetType}`)}
              </Text>
            </View>
            <Text variant="caption" color="textSecondary" style={styles.spaced}>
              {t('admin.reportedOn', { date: new Date(r.createdAt).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }) })}
            </Text>
            <Text style={styles.spaced}>{r.details.trim() || t('admin.noDetails')}</Text>

            <View style={styles.target}>
              <Text variant="caption" color="textSecondary">
                {t('admin.reportTarget')}
              </Text>
              {r.course ? (
                <>
                  <Text variant="bodyStrong">{r.course.title}</Text>
                  <Text variant="caption" color="textSecondary">
                    {r.course.source === 'official' ? t(`admin.status.${r.course.status}`) : t('admin.targetPrivate')}
                  </Text>
                </>
              ) : (
                <Text variant="callout" color="textSecondary">
                  {t('admin.targetUnavailable')}
                </Text>
              )}
            </View>

            <View style={styles.actions}>
              {r.status === 'open' ? (
                <>
                  <Button label={t('admin.resolve')} size="sm" icon="checkmark" disabled={busy} onPress={() => resolve.mutate({ id: r.id, next: 'reviewed' }, feedback)} testID={`admin-report-${r.id}-resolve`} />
                  <Button label={t('admin.dismiss')} size="sm" variant="secondary" disabled={busy} onPress={() => resolve.mutate({ id: r.id, next: 'dismissed' }, feedback)} />
                  {r.course && r.course.status !== 'archived' ? (
                    <Button label={t('admin.archiveCourse')} size="sm" variant="danger" icon="archive-outline" disabled={busy} onPress={() => void archiveCourse(r)} />
                  ) : null}
                </>
              ) : (
                <Button label={t('admin.reopen')} size="sm" variant="secondary" icon="refresh" disabled={busy} onPress={() => resolve.mutate({ id: r.id, next: 'open' }, feedback)} />
              )}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, textAlign: 'right' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  spaced: { marginTop: spacing.sm },
  target: { marginTop: spacing.md, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
});
