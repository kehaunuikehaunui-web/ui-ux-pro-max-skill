import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ToneKey } from '@/theme/themes';
import { radii } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';

/** Icon on a soft tinted square (subjects, assistants, list items). */
export function IconBadge({ icon, tone = 'indigo', size = 44 }: { icon: IconName; tone?: ToneKey; size?: number }) {
  const { tone: toneOf } = useTheme();
  const t = toneOf(tone);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size > 48 ? radii.lg : radii.md,
        backgroundColor: t.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} tint={t.fg} />
    </View>
  );
}
