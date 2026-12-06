import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { dayKeyToDate } from '@/domain/dates';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

/** 7-day XP bars. The whole chart is one accessible summary (values listed). */
export function WeekChart({ week, goal }: { week: Array<{ day: string; xp: number }>; goal: number }) {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  const max = Math.max(goal, ...week.map((d) => d.xp), 1);
  const label = (key: string) => dayKeyToDate(key).toLocaleDateString(i18n.language, { weekday: 'short' });
  const summary = week.map((d) => `${label(d.day)} ${d.xp} XP`).join(', ');
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={styles.chart}>
      {week.map((d) => {
        const reached = d.xp >= goal;
        return (
          <View key={d.day} style={styles.col}>
            <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
              <View
                style={[
                  styles.bar,
                  { height: `${Math.max(4, (d.xp / max) * 100)}%`, backgroundColor: reached ? colors.accent : colors.primary, opacity: d.xp > 0 ? 1 : 0.25 },
                ]}
              />
            </View>
            <Text variant="caption" color="textSecondary">
              {label(d.day).replace('.', '')}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', gap: spacing.sm, height: 120, alignItems: 'flex-end' },
  col: { flex: 1, alignItems: 'center', gap: spacing.xs, height: '100%' },
  track: { flex: 1, width: '100%', maxWidth: 28, borderRadius: radii.sm, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: radii.sm },
});
