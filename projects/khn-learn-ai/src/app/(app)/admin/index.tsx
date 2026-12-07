import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, StyleSheet, View } from 'react-native';

import { ASSISTANT_IDS, type AssistantId } from '@shared/contracts';

import { StatTile, UsageBars, UsageList } from '@/components/admin/AdminCharts';
import { AdminUnavailable } from '@/components/admin/AdminUnavailable';
import { Banner, Card, ListItem, Pill, Screen, SectionHeader, Skeleton, Text, type IconName } from '@/components/ui';
import { fillUsageDays, type AdminSection } from '@/domain/admin';
import { useAdminAccess, useAdminStats, useAuditLog, useDailyUsage, useUsageByAssistant } from '@/hooks/admin';
import { queryClient } from '@/lib/query';
import type { AuditEntry } from '@/services/admin';
import { userMessage } from '@/services/errors';
import type { ToneKey } from '@/theme/themes';
import { radii, spacing } from '@/theme/tokens';

type Link = { section: AdminSection; href: Href; icon: IconName; tone: ToneKey; title: string; badge?: number };

const AUDIT_KEYS = {
  'user.role': 'admin.auditActions.user-role',
  'course.status': 'admin.auditActions.course-status',
  'assistant.config': 'admin.auditActions.assistant-config',
  'subject.update': 'admin.auditActions.subject-update',
  'report.status': 'admin.auditActions.report-status',
} as const;

const isAssistant = (id: string): id is AssistantId => (ASSISTANT_IDS as readonly string[]).includes(id);

export default function AdminHomeScreen() {
  const { t, i18n } = useTranslation();
  const staff = useAdminAccess('reports');
  const overview = useAdminAccess('overview');
  const isAdmin = overview.ready;
  const stats = useAdminStats(isAdmin);
  const daily = useDailyUsage(isAdmin);
  const perAssistant = useUsageByAssistant(isAdmin);
  const audit = useAuditLog(isAdmin);
  const [refreshing, setRefreshing] = useState(false);

  if (!staff.ready) return <AdminUnavailable allowed={staff.allowed} online={staff.online} />;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.refetchQueries({ queryKey: ['admin'] });
    } finally {
      setRefreshing(false);
    }
  };

  const s = stats.data;
  const links: Link[] = [
    { section: 'reports', href: '/admin/reports', icon: 'flag-outline', tone: 'red', title: t('admin.reports'), badge: s?.open_reports },
    { section: 'courses', href: '/admin/courses', icon: 'library-outline', tone: 'indigo', title: t('admin.courses') },
    { section: 'users', href: '/admin/users', icon: 'people-outline', tone: 'teal', title: t('admin.users') },
    { section: 'assistants', href: '/admin/assistants', icon: 'sparkles-outline', tone: 'violet', title: t('admin.assistantsConfig') },
    { section: 'subjects', href: '/admin/subjects', icon: 'grid-outline', tone: 'amber', title: t('admin.subjects') },
  ];
  const visibleLinks = links.filter((l) => (l.section === 'reports' || l.section === 'courses' ? true : isAdmin));

  const auditTitle = (e: AuditEntry) => t(AUDIT_KEYS[e.action as keyof typeof AUDIT_KEYS] ?? 'admin.auditActions.other');
  const auditDetail = (e: AuditEntry) => {
    const d = e.details;
    const date = new Date(e.createdAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
    let what = '';
    if (e.action === 'course.status') what = `${String(d.title ?? '')} · ${String(d.from ?? '')} → ${String(d.to ?? '')}`;
    else if (e.action === 'user.role') what = String(d.role ?? '');
    else if (e.action === 'assistant.config') what = `${isAssistant(e.target) ? t(`assistants.${e.target}.name`) : e.target} · ${String(d.model ?? '')} · ${String(d.effort ?? '')}`;
    else if (e.action === 'subject.update') what = `${e.target} · ${String(d.name_fr ?? '')}`;
    else if (e.action === 'report.status') what = `${String(d.from ?? '')} → ${String(d.to ?? '')}`;
    return what ? `${what} — ${date}` : date;
  };

  const loadError = [stats.error, daily.error, perAssistant.error].find(Boolean);

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {!isAdmin ? <Banner tone="info" icon="shield-checkmark-outline" message={t('admin.moderatorScope')} /> : null}
      {loadError ? <Banner tone="danger" message={userMessage(loadError, t)} action={{ label: t('common.retry'), onPress: () => void refresh() }} /> : null}

      {isAdmin ? (
        <>
          <SectionHeader title={t('admin.overview')} />
          {s ? (
            <View style={styles.tiles} testID="admin-stats">
              <StatTile label={t('admin.users')} value={s.users} />
              <StatTile label={t('admin.newUsers7d')} value={s.new_users_7d} />
              <StatTile label={t('admin.activeLearners7d')} value={s.active_learners_7d} />
              <StatTile label={t('admin.childProfiles')} value={s.child_profiles} />
              <StatTile label={t('admin.coursesPublished')} value={s.courses_published} />
              <StatTile label={t('admin.coursesDraft')} value={s.courses_draft} />
              <StatTile label={t('admin.coursesAi')} value={s.courses_ai} />
              <StatTile label={t('admin.attempts7d')} value={s.quiz_attempts_7d} />
              <StatTile label={t('admin.aiCalls7d')} value={s.ai_requests_7d} />
              <StatTile label={t('admin.aiTokens7d')} value={s.ai_tokens_7d} />
              <StatTile label={t('admin.moderation7d')} value={s.moderation_7d} />
              <StatTile label={t('admin.openReports')} value={s.open_reports} />
            </View>
          ) : stats.isLoading ? (
            <Skeleton height={220} radius={radii.lg} />
          ) : null}

          {daily.data ? <UsageBars days={fillUsageDays(daily.data, 7)} /> : daily.isLoading ? <Skeleton height={220} radius={radii.lg} /> : null}

          {perAssistant.data && perAssistant.data.length > 0 ? (
            <Card>
              <Text variant="bodyStrong" accessibilityRole="header">
                {t('admin.usage')}
              </Text>
              <UsageList
                rows={perAssistant.data.map((r) => ({
                  label: isAssistant(r.assistantId) ? t(`assistants.${r.assistantId}.name`) : t('admin.system'),
                  requests: r.requests,
                  detail: `${t('admin.blockedShort')} : ${r.blocked} · ${t('admin.errorsShort')} : ${r.errors}`,
                }))}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      <SectionHeader title={t('admin.sections')} />
      <Card padding="sm">
        {visibleLinks.map((l) => (
          <ListItem
            key={l.section}
            icon={l.icon}
            tone={l.tone}
            title={l.title}
            right={l.badge ? <Pill label={String(l.badge)} tone="red" /> : undefined}
            onPress={() => router.push(l.href)}
            testID={`admin-link-${l.section}`}
          />
        ))}
      </Card>

      {isAdmin ? (
        <>
          <SectionHeader title={t('admin.audit')} />
          {(audit.data ?? []).length === 0 ? (
            <Text color="textSecondary">{audit.isLoading ? '' : t('admin.noAudit')}</Text>
          ) : (
            <Card padding="none">
              {(audit.data ?? []).map((e) => (
                <ListItem key={e.id} title={auditTitle(e)} subtitle={auditDetail(e)} icon="document-lock-outline" tone="slate" />
              ))}
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
