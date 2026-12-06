import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ToneKey } from '@/theme/themes';
import { radii, spacing } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Props = { label: string; tone?: ToneKey; icon?: IconName };

/** Small non-interactive status label. Never relies on colour alone (always has text). */
export function Pill({ label, tone = 'slate', icon }: Props) {
  const { tone: toneOf } = useTheme();
  const t = toneOf(tone);
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      {icon ? <Icon name={icon} size={14} tint={t.fg} /> : null}
      <Text variant="caption" tint={t.fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xxs + 1,
    borderRadius: radii.pill,
  },
});
