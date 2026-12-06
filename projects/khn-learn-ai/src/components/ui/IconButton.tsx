import type { StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radii, touchTarget } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  icon: IconName;
  onPress?: () => void;
  /** Required: icon-only buttons need an accessible name. */
  accessibilityLabel: string;
  variant?: 'plain' | 'soft' | 'filled';
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function IconButton({ icon, onPress, accessibilityLabel, variant = 'plain', size = touchTarget, disabled, style, testID }: Props) {
  const { colors } = useTheme();
  const bg = variant === 'filled' ? colors.primary : variant === 'soft' ? colors.surfaceMuted : 'transparent';
  const fg = variant === 'filled' ? colors.onPrimary : colors.text;
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      pressedScale={0.92}
      style={[
        {
          width: size,
          height: size,
          borderRadius: variant === 'plain' ? size / 2 : radii.md,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.46)} tint={fg} />
    </PressableScale>
  );
}
