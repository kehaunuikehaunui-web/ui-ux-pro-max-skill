import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorRoles } from '@/theme/themes';
import { typeScale, type TypeVariant } from '@/theme/tokens';

export type TextProps = RNTextProps & {
  variant?: TypeVariant;
  color?: keyof ColorRoles;
  tint?: string;
  align?: 'left' | 'center' | 'right';
};

const HEADINGS: TypeVariant[] = ['display', 'title1', 'title2', 'title3'];

export function Text({ variant = 'body', color = 'text', tint, align, style, ...rest }: TextProps) {
  const { colors, textScale } = useTheme();
  const t = typeScale[variant];
  return (
    <RNText
      accessibilityRole={HEADINGS.includes(variant) ? 'header' : undefined}
      maxFontSizeMultiplier={2}
      {...rest}
      style={[
        {
          fontFamily: t.fontFamily,
          fontSize: Math.round(t.fontSize * textScale),
          lineHeight: Math.round(t.lineHeight * textScale),
          letterSpacing: t.letterSpacing,
          color: tint ?? colors[color],
          textAlign: align,
        },
        variant === 'overline' && { textTransform: 'uppercase' },
        style,
      ]}
    />
  );
}
