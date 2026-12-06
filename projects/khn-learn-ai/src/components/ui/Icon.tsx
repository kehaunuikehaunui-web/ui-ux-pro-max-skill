import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorRoles } from '@/theme/themes';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type Props = {
  name: IconName;
  size?: number;
  color?: keyof ColorRoles;
  /** Raw colour (tones). Prefer `color` roles. */
  tint?: string;
  /** Decorative by default: hidden from screen readers. */
  accessibilityLabel?: string;
};

export function Icon({ name, size = 22, color = 'text', tint, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  return (
    <Ionicons
      name={name}
      size={size}
      color={tint ?? colors[color]}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
