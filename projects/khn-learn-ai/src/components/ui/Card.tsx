import type { ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

import { PressableScale } from './PressableScale';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  variant?: 'default' | 'muted' | 'outline' | 'primarySoft';
  padding?: keyof typeof spacing;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
};

export function Card({ children, onPress, variant = 'default', padding = 'lg', style, accessibilityLabel, accessibilityHint, testID }: Props) {
  const { colors, dark } = useTheme();
  const bg =
    variant === 'muted' ? colors.surfaceMuted : variant === 'primarySoft' ? colors.primarySoft : variant === 'outline' ? 'transparent' : colors.surface;
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: radii.lg,
    padding: spacing[padding],
    borderWidth: variant === 'primarySoft' ? 0 : 1,
    borderColor: colors.border,
    ...(variant === 'default' && !dark
      ? Platform.select<ViewStyle>({
          ios: { shadowColor: '#0F172A', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
          android: { elevation: 1 },
          default: { boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)' },
        })
      : null),
  };

  if (onPress) {
    return (
      <PressableScale
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        pressedScale={0.985}
        style={[base, style]}
      >
        {children}
      </PressableScale>
    );
  }
  return (
    <View testID={testID} style={[base, style]} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}
