import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import { compactNumber, niceCeil, type UsageDay } from '@/domain/admin';
import { dayKeyToDate } from '@/domain/dates';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

const CHART_HEIGHT = 140;
/** Room above the tallest bar for its value label. */
const LABEL_SPACE = 22;
const GUTTER = 36;
const BAR_WIDTH = 20;

/** Stat tile: sentence-case label, one compact value. */
export function StatTile({ label, value, testID }: { label: string; value: number; testID?: string }) {
  const { i18n } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]} accessible accessibilityLabel={`${label} : ${value}`} testID={testID}>
      <Text variant="caption" color="textSecondary" numberOfLines={2}>
        {label}
      </Text>
      <Text variant="title2">{compactNumber(value, i18n.language)}</Text>
    </View>
  );
}

/**
 * Requests per day, one series (no legend: the title names it). Bars grow from one
 * baseline with a rounded data end; the peak carries the only direct label; a tap
 * (or screen-reader focus) gives each day's value, and a table view lists them all.
 */
export function UsageBars({ days }: { days: UsageDay[] }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [selected, setSelected] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const total = days.reduce((sum, d) => sum + d.requests, 0);
  const peakIndex = days.reduce((best, d, i) => (d.requests > days[best].requests ? i : best), 0);
  const axisMax = niceCeil(Math.max(...days.map((d) => d.requests), 1));
  const dayLabel = (key: string, style: 'short' | 'long' = 'short') =>
    dayKeyToDate(key).toLocaleDateString(i18n.language, style === 'short' ? { weekday: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' });
  const focus = selected ?? null;

  if (total === 0) {
    return (
      <Card>
        <Text variant="bodyStrong" accessibilityRole="header">
          {t('admin.usageDaily')}
        </Text>
        <Text color="textSecondary" style={styles.spaced}>
          {t('admin.noUsage')}
        </Text>
      </Card>
    );
  }

  return (
    <Card testID="admin-usage-chart">
      <Text variant="bodyStrong" accessibilityRole="header">
        {t('admin.usageDaily')}
      </Text>
      <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite" style={styles.readout}>
        {focus !== null
          ? t('admin.barValue', { day: dayLabel(days[focus].day, 'long'), count: days[focus].requests, blocked: days[focus].blocked })
          : t('admin.chartSummary', { total, max: days[peakIndex].requests, day: dayLabel(days[peakIndex].day, 'long') })}
      </Text>

      <View style={styles.plot}>
        <View style={styles.gutter}>
          <Text variant="caption" color="textMuted" style={styles.tickTop}>
            {compactNumber(axisMax, i18n.language)}
          </Text>
          <Text variant="caption" color="textMuted" style={styles.tickZero}>
            0
          </Text>
        </View>
        <View style={[styles.area, { borderBottomColor: colors.borderStrong }]}>
          <View style={[styles.gridline, { borderColor: colors.border }]} />
          <View style={styles.columns}>
            {days.map((d, i) => {
              const height = d.requests > 0 ? Math.max(2, (d.requests / axisMax) * CHART_HEIGHT) : 0;
              const active = focus === i;
              const labelled = focus === null ? i === peakIndex : active;
              return (
                <Pressable
                  key={d.day}
                  style={styles.column}
                  onPress={() => setSelected(active ? null : i)}
                  accessibilityRole="button"
                  accessibilityLabel={t('admin.barValue', { day: dayLabel(d.day, 'long'), count: d.requests, blocked: d.blocked })}
                  accessibilityState={{ selected: active }}
                  testID={`usage-bar-${i}`}
                >
                  {labelled ? (
                    <Text variant="caption" style={styles.peak}>
                      {compactNumber(d.requests, i18n.language)}
                    </Text>
                  ) : null}
                  <View style={[styles.bar, { height, backgroundColor: colors.primary, opacity: focus === null || active ? 1 : 0.45 }]} />
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <View style={styles.dayLabels}>
        {days.map((d) => (
          <Text key={d.day} variant="caption" color="textSecondary" align="center" style={styles.flex} numberOfLines={1}>
            {dayLabel(d.day)}
          </Text>
        ))}
      </View>

      <Button label={table ? t('admin.hideTable') : t('admin.showTable')} variant="ghost" size="sm" icon="grid-outline" onPress={() => setTable(!table)} style={styles.spaced} />
      {table ? (
        <View accessibilityRole="list">
          <View style={[styles.tableRow, { borderColor: colors.border }]}>
            <Text variant="caption" color="textSecondary" style={styles.cellDay}>
              {t('admin.day')}
            </Text>
            <Text variant="caption" color="textSecondary" style={styles.cell}>
              {t('admin.requests')}
            </Text>
            <Text variant="caption" color="textSecondary" style={styles.cell}>
              {t('admin.blockedShort')}
            </Text>
            <Text variant="caption" color="textSecondary" style={styles.cell}>
              {t('admin.tokens')}
            </Text>
          </View>
          {days.map((d) => (
            <View key={d.day} style={[styles.tableRow, { borderColor: colors.border }]} accessible>
              <Text variant="callout" style={styles.cellDay}>
                {dayLabel(d.day, 'long')}
              </Text>
              <Text variant="callout" style={[styles.cell, styles.tabular]}>
                {d.requests}
              </Text>
              <Text variant="callout" style={[styles.cell, styles.tabular]}>
                {d.blocked}
              </Text>
              <Text variant="callout" style={[styles.cell, styles.tabular]}>
                {compactNumber(d.tokens, i18n.language)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

/** Requests per assistant as a ranked bar list (one hue; the row label names the bar). */
export function UsageList({ rows }: { rows: { label: string; requests: number; detail: string }[] }) {
  const { i18n } = useTranslation();
  const { colors } = useTheme();
  const max = Math.max(...rows.map((r) => r.requests), 1);
  return (
    <View style={styles.list}>
      {rows.map((r) => (
        <View key={r.label} style={styles.listRow} accessible accessibilityLabel={`${r.label} : ${r.requests}. ${r.detail}`}>
          <View style={styles.listHeader}>
            <Text variant="callout" style={styles.flex} numberOfLines={1}>
              {r.label}
            </Text>
            <Text variant="callout" style={styles.tabular}>
              {compactNumber(r.requests, i18n.language)}
            </Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.hbar, { width: `${Math.max(1, (r.requests / max) * 100)}%`, backgroundColor: colors.primary }]} />
          </View>
          {r.detail ? (
            <Text variant="caption" color="textSecondary">
              {r.detail}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  spaced: { marginTop: spacing.sm, alignSelf: 'flex-start' },
  tile: { flexBasis: '47%', flexGrow: 1, minWidth: 140, padding: spacing.md, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.xs },
  readout: { marginTop: spacing.xs, minHeight: 32 },
  plot: { marginTop: spacing.md, flexDirection: 'row' },
  gutter: { width: GUTTER, height: LABEL_SPACE + CHART_HEIGHT },
  tickTop: { position: 'absolute', top: LABEL_SPACE - 8, right: spacing.xs },
  tickZero: { position: 'absolute', bottom: -8, right: spacing.xs },
  area: { flex: 1, height: LABEL_SPACE + CHART_HEIGHT, borderBottomWidth: 1 },
  gridline: { position: 'absolute', top: LABEL_SPACE, left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  columns: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'flex-end' },
  column: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', minWidth: 32 },
  bar: { width: BAR_WIDTH, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  peak: { marginBottom: spacing.xs },
  dayLabels: { flexDirection: 'row', marginLeft: GUTTER, marginTop: spacing.xs },
  tableRow: { flexDirection: 'row', paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
  cellDay: { flex: 2 },
  cell: { flex: 1, textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { gap: spacing.md, marginTop: spacing.sm },
  listRow: { gap: spacing.xs },
  listHeader: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  track: { height: 12 },
  hbar: { height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
});
