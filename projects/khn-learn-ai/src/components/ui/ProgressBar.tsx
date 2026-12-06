import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { motion, radii } from '@/theme/tokens';

type Props = {
  value: number; // 0..1
  height?: number;
  color?: string;
  trackColor?: string;
  accessibilityLabel?: string;
};

export function ProgressBar({ value, height = 8, color, trackColor, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const progress = useSharedValue(reduceMotion ? clamped : 0);

  useEffect(() => {
    progress.value = reduceMotion ? clamped : withTiming(clamped, { duration: motion.slow });
  }, [clamped, progress, reduceMotion]);

  // Animate transform (scaleX) rather than width: no layout thrash.
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: radii.pill, backgroundColor: trackColor ?? colors.surfaceMuted, overflow: 'hidden' }}
    >
      <Animated.View
        style={[
          { height, width: '100%', borderRadius: radii.pill, backgroundColor: color ?? colors.primary, transformOrigin: 'left' },
          fill,
        ]}
      />
    </View>
  );
}
