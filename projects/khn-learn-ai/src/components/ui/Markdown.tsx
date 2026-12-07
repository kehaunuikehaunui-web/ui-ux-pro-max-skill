import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text as RNText, View } from 'react-native';

import { parseMarkdown, type Inline } from '@/lib/markdown';
import { frenchSpacing } from '@/lib/typography';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

/**
 * Plain nested spans: they inherit the size, weight and colour of the block around them
 * (heading, quote, table header), and only add emphasis or code styling.
 */
function Inlines({ inlines }: { inlines: Inline[] }) {
  const { colors } = useTheme();
  return (
    <>
      {inlines.map((s, k) => (
        <RNText
          key={k}
          style={[
            s.bold && { fontFamily: fontFamily.bold },
            s.italic && { fontStyle: 'italic' },
            s.code && { fontFamily: 'monospace', backgroundColor: colors.surfaceMuted, color: colors.primaryText },
          ]}
        >
          {s.code ? s.text : frenchSpacing(s.text)}
        </RNText>
      ))}
    </>
  );
}

/** Renders the supported Markdown subset with theme typography. Text is selectable. */
export function Markdown({ source, compact = false }: { source: string; compact?: boolean }) {
  const { colors } = useTheme();
  const blocks = useMemo(() => parseMarkdown(source), [source]);

  return (
    <View style={{ gap: compact ? spacing.sm : spacing.md }}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading':
            return (
              <Text
                key={i}
                variant={b.level === 1 ? 'title2' : b.level === 2 ? 'title3' : 'bodyStrong'}
                accessibilityRole="header"
                selectable
                style={{ marginTop: i > 0 ? spacing.sm : 0 }}
              >
                <Inlines inlines={b.inlines} />
              </Text>
            );
          case 'paragraph':
            return (
              <Text key={i} variant="body" selectable>
                <Inlines inlines={b.inlines} />
              </Text>
            );
          case 'quote':
            return (
              <View key={i} style={[styles.quote, { borderLeftColor: colors.primary, backgroundColor: colors.primarySoft }]}>
                <Text variant="body" color="onPrimarySoft" selectable>
                  <Inlines inlines={b.inlines} />
                </Text>
              </View>
            );
          case 'list':
            return (
              <View key={i} style={styles.list}>
                {b.items.map((it, k) => (
                  <View key={k} style={[styles.listItem, it.depth === 1 && styles.nested]}>
                    <Text variant="body" color="textSecondary" style={styles.marker}>
                      {b.ordered ? `${b.start + k}.` : it.depth === 1 ? '◦' : '•'}
                    </Text>
                    <Text variant="body" selectable style={styles.flex}>
                      <Inlines inlines={it.inlines} />
                    </Text>
                  </View>
                ))}
              </View>
            );
          case 'code':
            return (
              <ScrollView key={i} horizontal style={[styles.code, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Text variant="mono" selectable style={{ padding: spacing.md }}>
                  {b.text}
                </Text>
              </ScrollView>
            );
          case 'rule':
            return <View key={i} style={[styles.rule, { backgroundColor: colors.border }]} />;
          case 'table':
            return (
              <ScrollView key={i} horizontal>
                <View style={[styles.table, { borderColor: colors.border }]}>
                  {[b.header, ...b.rows].map((row, r) => (
                    <View key={r} style={[styles.tr, r === 0 && { backgroundColor: colors.surfaceMuted }, { borderColor: colors.border }]}>
                      {row.map((cell, c) => (
                        <View key={c} style={[styles.td, { borderColor: colors.border }]}>
                          <Text variant={r === 0 ? 'bodyStrong' : 'callout'} selectable>
                            <Inlines inlines={cell} />
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            );
        }
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  quote: { borderLeftWidth: 4, padding: spacing.md, borderRadius: radii.sm },
  list: { gap: spacing.xs },
  listItem: { flexDirection: 'row', gap: spacing.sm },
  nested: { paddingLeft: spacing.xl },
  marker: { minWidth: 20 },
  flex: { flex: 1 },
  code: { borderRadius: radii.sm, borderWidth: 1 },
  rule: { height: 1, marginVertical: spacing.sm },
  table: { borderWidth: 1, borderRadius: radii.sm, overflow: 'hidden' },
  tr: { flexDirection: 'row', borderBottomWidth: 1 },
  td: { minWidth: 120, maxWidth: 260, padding: spacing.sm, borderRightWidth: 1 },
});
