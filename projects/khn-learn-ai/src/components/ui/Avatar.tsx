import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ToneKey } from '@/theme/themes';

import { Text } from './Text';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function Avatar({ name, tone = 'indigo', size = 44 }: { name: string; tone?: ToneKey; size?: number }) {
  const { tone: toneOf } = useTheme();
  const t = toneOf(tone);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text variant={size >= 56 ? 'title2' : 'bodyStrong'} tint={t.fg} maxFontSizeMultiplier={1.2}>
        {initials(name)}
      </Text>
    </View>
  );
}
