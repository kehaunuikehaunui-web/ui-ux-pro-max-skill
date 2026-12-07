import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { BADGE_META } from '@/components/learning/badges';
import { StatusBanners } from '@/components/learning/StatusBanners';
import { Avatar, Card, IconBadge, ListItem, Pill, ProgressBar, Screen, SectionHeader, Skeleton, Text } from '@/components/ui';
import { BADGE_IDS } from '@/domain/gamification';
import { useProfileStats } from '@/hooks/queries';
import { isBackendConfigured } from '@/lib/env';
import { useAppSession, useLearner } from '@/providers/SessionProvider';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { radii, spacing } from '@/theme/tokens';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const learner = useLearner();
  const { isGuest, isChildMode, learners } = useAppSession();
  const role = useSession((s) => s.role);
  const email = useSession((s) => s.email);
  const stats = useProfileStats(learner.id);
  const s = stats.data;
  const earned = new Set((s?.badges ?? []).map((b) => b.badgeId));
  const children = learners.filter((l) => l.kind === 'child');

  return (
    <Screen insetTop>
      <View style={styles.header}>
        <Avatar name={learner.displayName} tone={learner.avatarTone} size={72} />
        <View style={styles.flex}>
          <Text variant="title1" accessibilityRole="header" numberOfLines={2}>
            {learner.displayName}
          </Text>
          {isChildMode ? <Pill label={t('profile.childMode')} tone="violet" icon="happy-outline" /> : null}
          {!isChildMode && email ? (
            <Text variant="caption" color="textSecondary" numberOfLines={1}>
              {email}
            </Text>
          ) : null}
          {isGuest ? (
            <Text variant="caption" color="textSecondary">
              {t('profile.guest')}
            </Text>
          ) : null}
        </View>
      </View>

      <StatusBanners />

      {!s ? (
        <Skeleton height={150} radius={radii.lg} />
      ) : (
        <Card variant="primarySoft">
          <View style={styles.levelRow}>
            <IconBadge icon="trophy" tone="amber" size={52} />
            <View style={styles.flex}>
              <Text variant="title2" color="onPrimarySoft">
                {t('profile.level', { level: s.level.level })}
              </Text>
              <Text color="onPrimarySoft">{t('profile.xpTotal', { xp: s.totalXp })}</Text>
            </View>
          </View>
          <View style={styles.levelBar}>
            <ProgressBar value={s.level.progress} accessibilityLabel={t('profile.nextLevel', { xp: s.level.xpForNextLevel, level: s.level.level + 1 })} />
            <Text variant="caption" color="onPrimarySoft">
              {t('profile.nextLevel', { xp: s.level.xpForNextLevel, level: s.level.level + 1 })}
            </Text>
          </View>
        </Card>
      )}

      <SectionHeader title={t('profile.stats')} />
      <View style={styles.grid}>
        <Stat icon="book-outline" tone="indigo" label={t('profile.lessonsCompleted')} value={s ? String(s.lessonsCompleted) : '–'} />
        <Stat icon="help-circle-outline" tone="teal" label={t('profile.quizzesTaken')} value={s ? String(s.quizzesCompleted) : '–'} />
        <Stat
          icon="analytics-outline"
          tone="blue"
          label={t('profile.averageScore')}
          value={s?.averagePercent === null || s?.averagePercent === undefined ? '–' : `${s.averagePercent} %`}
        />
        <Stat icon="flame-outline" tone="orange" label={t('profile.streak')} value={s ? t('profile.days', { count: s.streak.current }) : '–'} />
        <Stat icon="ribbon-outline" tone="rose" label={t('profile.bestStreak')} value={s ? t('profile.days', { count: s.streak.best }) : '–'} />
        <Stat icon="school-outline" tone="green" label={t('badges.course_completed.name')} value={s ? String(s.coursesCompleted) : '–'} />
      </View>

      <SectionHeader
        title={`${t('profile.badges')} · ${earned.size}/${BADGE_IDS.length}`}
        action={{ label: t('common.seeAll'), onPress: () => router.push('/badges'), icon: 'arrow-forward' }}
      />
      <View style={styles.badges} accessible accessibilityLabel={`${t('profile.badges')} ${earned.size}/${BADGE_IDS.length}`}>
        {BADGE_IDS.map((id) => (
          <View key={id} style={{ opacity: earned.has(id) ? 1 : 0.35 }}>
            <IconBadge icon={earned.has(id) ? BADGE_META[id].icon : 'lock-closed'} tone={earned.has(id) ? BADGE_META[id].tone : 'slate'} size={44} />
          </View>
        ))}
      </View>

      {isChildMode ? (
        <Card padding="none">
          <ListItem title={t('parental.exitChildMode')} icon="log-out-outline" tone="violet" onPress={() => router.push({ pathname: '/pin', params: { next: 'exit' } })} />
          <ListItem title={t('profile.settings')} icon="settings-outline" tone="slate" onPress={() => router.push('/settings')} />
        </Card>
      ) : (
        <>
          <SectionHeader title={t('profile.account')} />
          <Card padding="none">
            {!isGuest ? (
              <ListItem
                title={t('profile.children')}
                subtitle={children.length ? children.map((c) => c.displayName).join(', ') : t('learners.addChild')}
                icon="people-outline"
                tone="teal"
                onPress={() => router.push('/learners')}
                testID="profile-children"
              />
            ) : isBackendConfigured ? (
              <ListItem title={t('profile.signIn')} subtitle={t('profile.createAccountCta')} icon="person-add-outline" tone="indigo" onPress={() => useSettings.getState().setGuestMode(false)} />
            ) : null}
            <ListItem title={t('profile.settings')} icon="settings-outline" tone="slate" onPress={() => router.push('/settings')} testID="profile-settings" />
            {!isGuest && (role === 'admin' || role === 'moderator') ? (
              <ListItem title={t('profile.admin')} icon="shield-checkmark-outline" tone="red" onPress={() => router.push('/admin')} />
            ) : null}
          </Card>
        </>
      )}
    </Screen>
  );
}

function Stat({ icon, tone, label, value }: { icon: Parameters<typeof IconBadge>[0]['icon']; tone: Parameters<typeof IconBadge>[0]['tone']; label: string; value: string }) {
  return (
    <Card style={styles.stat} accessibilityLabel={`${label} : ${value}`}>
      <IconBadge icon={icon} tone={tone} size={36} />
      <Text variant="title3" numberOfLines={1}>
        {value}
      </Text>
      <Text variant="caption" color="textSecondary" numberOfLines={2}>
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  levelBar: { gap: spacing.sm, marginTop: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  stat: { flexBasis: '30%', flexGrow: 1, minWidth: 140, gap: spacing.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
