import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useSettings } from '@/stores/settings';
import { motion } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Scale when pressed (1 = no scale). */
  pressedScale?: number;
  haptic?: boolean;
};

/** Pressable with a subtle scale + opacity feedback (disabled with reduced motion). */
export function PressableScale({
  style,
  children,
  pressedScale = 0.97,
  haptic = false,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const hapticsEnabled = useSettings((s) => s.haptics);
  const pressed = useSharedValue(0);

  // The press feedback dims from the caller's own opacity (a disabled button stays dimmed).
  const flatOpacity = StyleSheet.flatten(style)?.opacity;
  const baseOpacity = typeof flatOpacity === 'number' ? flatOpacity : 1;
  const animatedStyle = useAnimatedStyle(
    () => ({
      opacity: baseOpacity * (1 - pressed.value * 0.12),
      transform: [{ scale: reduceMotion ? 1 : 1 - pressed.value * (1 - pressedScale) }],
    }),
    [baseOpacity, reduceMotion, pressedScale],
  );

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        pressed.value = withTiming(1, { duration: motion.instant });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withTiming(0, { duration: motion.fast });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic && hapticsEnabled && Platform.OS !== 'web') {
          void Haptics.selectionAsync().catch(() => undefined);
        }
        onPress?.(e);
      }}
      style={[style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}
