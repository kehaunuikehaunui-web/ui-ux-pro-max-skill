import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

import { PressableScale } from './PressableScale';
import { Text } from './Text';

type Option<T extends string> = { value: T; label: string };

const HIT_SLOP = { top: spacing.xs, bottom: spacing.xs, left: spacing.xs / 2, right: spacing.xs / 2 };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
};

export function SegmentedControl<T extends string>({ options, value, onChange, accessibilityLabel }: Props<T>) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <PressableScale
            key={o.value}
            onPress={() => onChange(o.value)}
            haptic
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.label}
            // The track's padding and gaps belong to the nearest segment: 48 pt touch target.
            hitSlop={HIT_SLOP}
            style={[styles.segment, selected && { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text variant="callout" color={selected ? 'text' : 'textSecondary'} align="center">
              {o.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// Segments share one row when the labels fit and wrap to another row when they do not
// (long translations, large text): a label is never truncated or cut mid-word.
const styles = StyleSheet.create({
  track: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: radii.md, padding: spacing.xs, gap: spacing.xs },
  segment: {
    flexGrow: 1,
    flexBasis: 'auto',
    minHeight: 40,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
    borderColor: 'transparent',
  },
});
