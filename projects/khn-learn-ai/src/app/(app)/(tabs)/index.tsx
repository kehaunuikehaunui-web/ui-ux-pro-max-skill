import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { CourseCard } from '@/components/learning/CourseCard';
import { StatusBanners } from '@/components/learning/StatusBanners';
import { WeekChart } from '@/components/learning/WeekChart';
import { Avatar, Card, EmptyState, Icon, IconBadge, PressableScale, ProgressBar, ProgressRing, Screen, SectionHeader, Skeleton, Text, type IconName } from '@/components/ui';
import { useDashboard } from '@/hooks/queries';
import { useLearner } from '@/providers/SessionProvider';
import { syncNow } from '@/services/sync';
import { useSession } from '@/stores/session';
import type { ToneKey } from '@/theme/themes';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

type QuickAction = { icon: IconName; tone: ToneKey; label: string; href: Href };

export default function HomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const learner = useLearner();
  const dashboard = useDashboard(learner);
  const pendingAction = useSession((s) => s.pendingAction);

  useEffect(() => {
    if (pendingAction === 'addChild') {
      useSession.getState().setPendingAction(null);
      router.push('/learners/new');
    }
  }, [pendingAction]);

  const d = dashboard.data;
  const greeting = new Date().getHours() < 18 ? 'home.greetingMorning' : 'home.greetingEvening';
  const goalProgress = d ? Math.min(1, d.todayXp / learner.dailyGoalXp) : 0;

  const actions: QuickAction[] = [
    { icon: 'chatbubbles-outline', tone: 'indigo', label: t('home.askTeacher'), href: '/chat/teacher' },
    { icon: 'sparkles-outline', tone: 'violet', label: t('home.createCourse'), href: '/tools/create-course' },
    { icon: 'timer-outline', tone: 'orange', label: t('home.mockExam'), href: '/exam' },
    { icon: 'document-text-outline', tone: 'teal', label: t('home.summarize'), href: '/tools/summarize' },
    { icon: 'language-outline', tone: 'blue', label: t('home.translate'), href: '/tools/translate' },
    { icon: 'mic-outline', tone: 'rose', label: t('home.voice'), href: '/voice' },
  ];

  return (
    <Screen
      insetTop
      refreshControl={<RefreshControl refreshing={dashboard.isRefetching} onRefresh={() => void syncNow().then(() => dashboard.refetch())} />}
    >
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text variant="callout" color="textSecondary">
            {t('common.appName')}
          </Text>
          <Text variant="title1" accessibilityRole="header" numberOfLines={2}>
            {t(greeting, { name: learner.displayName })}
          </Text>
        </View>
        <PressableScale onPress={() => router.push('/profile')} accessibilityRole="button" accessibilityLabel={t('profile.title')}>
          <Avatar name={learner.displayName} tone={learner.avatarTone} size={48} />
        </PressableScale>
      </View>

      <StatusBanners />

      {!d ? (
        <Skeleton height={180} radius={radii.lg} />
      ) : (
        <Card variant="primarySoft">
          <View style={styles.heroRow}>
            <ProgressRing value={d.level.progress} size={84} accessibilityLabel={t('home.level', { level: d.level.level })}>
              <Text variant="caption" tint={colors.onPrimarySoft}>
                {t('profile.level', { level: '' }).trim()}
              </Text>
              <Text variant="title2" tint={colors.onPrimarySoft}>
                {d.level.level}
              </Text>
            </ProgressRing>
            <View style={styles.flex}>
              <View style={styles.streak}>
                <Icon name="flame" size={20} tint={colors.accentText} />
                <Text variant="bodyStrong" tint={colors.onPrimarySoft}>
                  {d.streak.current > 0 ? t('home.streak', { count: d.streak.current }) : t('home.streakZero')}
                </Text>
              </View>
              <Text variant="caption" tint={colors.onPrimarySoft}>
                {t('profile.xpTotal', { xp: d.totalXp })}
              </Text>
            </View>
          </View>
          <View style={styles.goal}>
            <View style={styles.goalLabel}>
              <Text variant="bodyStrong" tint={colors.onPrimarySoft}>
                {t('home.dailyGoal')}
              </Text>
              <Text variant="callout" tint={colors.onPrimarySoft}>
                {t('home.xpProgress', { xp: d.todayXp, goal: learner.dailyGoalXp })}
              </Text>
            </View>
            <ProgressBar value={goalProgress} height={10} accessibilityLabel={t('home.xpProgress', { xp: d.todayXp, goal: learner.dailyGoalXp })} />
            {goalProgress >= 1 ? (
              <Text variant="caption" tint={colors.onPrimarySoft}>
                {t('home.goalReached')}
              </Text>
            ) : null}
          </View>
        </Card>
      )}

      {d?.resume ? (
        <>
          <SectionHeader title={t('home.continueLearning')} />
          <CourseCard course={d.resume} onPress={() => router.push(`/course/${d.resume!.id}`)} />
        </>
      ) : null}

      {d && d.dueCards > 0 ? (
        <Card onPress={() => router.push('/review')} accessibilityLabel={t('home.dueCards', { count: d.dueCards })}>
          <View style={styles.row}>
            <IconBadge icon="layers" tone="amber" />
            <Text variant="bodyStrong" style={styles.flex}>
              {t('home.dueCards', { count: d.dueCards })}
            </Text>
            <Icon name="chevron-forward" color="textMuted" />
          </View>
        </Card>
      ) : null}

      <SectionHeader title={t('home.quickActions')} />
      <View style={styles.grid}>
        {actions.map((a) => (
          <Card key={a.label} onPress={() => router.push(a.href)} style={styles.action} padding="md" accessibilityLabel={a.label}>
            <IconBadge icon={a.icon} tone={a.tone} size={40} />
            <Text variant="callout" numberOfLines={2}>
              {a.label}
            </Text>
          </Card>
        ))}
      </View>

      {d ? (
        <>
          <SectionHeader title={t('home.weekly')} />
          <Card>
            <WeekChart week={d.week} goal={learner.dailyGoalXp} />
          </Card>
        </>
      ) : null}

      <SectionHeader title={t('home.recommended')} action={{ label: t('common.seeAll'), onPress: () => router.push('/library'), icon: 'arrow-forward' }} />
      {d && d.recommended.length === 0 && !d.resume ? (
        <EmptyState icon="library-outline" title={t('home.emptyStart')} action={{ label: t('tabs.library'), onPress: () => router.push('/library') }} />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel}>
          {(d?.recommended ?? []).map((c) => (
            <CourseCard key={c.id} course={c} compact onPress={() => router.push(`/course/${c.id}`)} />
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  streak: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  goal: { marginTop: spacing.lg, gap: spacing.sm },
  goalLabel: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm, flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexBasis: '31%', flexGrow: 1, minWidth: 100, gap: spacing.sm, minHeight: 104 },
  carousel: { gap: spacing.md, paddingRight: spacing.lg },
});
