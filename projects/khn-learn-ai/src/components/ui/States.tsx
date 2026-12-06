import { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { IconBadge } from './IconBadge';
import { Text } from './Text';

type Action = { label: string; onPress: () => void; icon?: IconName };

export function EmptyState({ icon, title, description, action }: { icon: IconName; title: string; description?: string; action?: Action }) {
  return (
    <View style={styles.center}>
      <IconBadge icon={icon} tone="indigo" size={64} />
      <Text variant="title3" align="center">
        {title}
      </Text>
      {description ? (
        <Text variant="body" color="textSecondary" align="center">
          {description}
        </Text>
      ) : null}
      {action ? <Button label={action.label} icon={action.icon} onPress={action.onPress} style={styles.action} /> : null}
    </View>
  );
}

export function ErrorState({ title, message, retryLabel, onRetry }: { title: string; message: string; retryLabel?: string; onRetry?: () => void }) {
  return (
    <View style={styles.center} accessibilityRole="alert">
      <IconBadge icon="cloud-offline-outline" tone="red" size={64} />
      <Text variant="title3" align="center">
        {title}
      </Text>
      <Text variant="body" color="textSecondary" align="center">
        {message}
      </Text>
      {onRetry && retryLabel ? <Button label={retryLabel} icon="refresh" variant="secondary" onPress={onRetry} style={styles.action} /> : null}
    </View>
  );
}

export function Skeleton({ width = '100%', height = 16, radius = radii.sm }: { width?: DimensionValue; height?: number; radius?: number }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduceMotion) opacity.value = withRepeat(withTiming(0.45, { duration: 800 }), -1, true);
  }, [opacity, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.skeleton }, style]}
    />
  );
}

type BannerTone = 'info' | 'warning' | 'danger' | 'success';

export function Banner({ tone = 'info', icon, title, message, action }: { tone?: BannerTone; icon?: IconName; title?: string; message: string; action?: Action }) {
  const { colors } = useTheme();
  const map = {
    info: { bg: colors.primarySoft, fg: colors.onPrimarySoft, icon: 'information-circle' as IconName },
    warning: { bg: colors.warningSoft, fg: colors.onWarningSoft, icon: 'warning' as IconName },
    danger: { bg: colors.dangerSoft, fg: colors.onDangerSoft, icon: 'alert-circle' as IconName },
    success: { bg: colors.successSoft, fg: colors.onSuccessSoft, icon: 'checkmark-circle' as IconName },
  }[tone];
  return (
    <View style={[styles.banner, { backgroundColor: map.bg }]} accessibilityRole={tone === 'danger' ? 'alert' : 'summary'}>
      <Icon name={icon ?? map.icon} size={20} tint={map.fg} />
      <View style={styles.bannerTexts}>
        {title ? (
          <Text variant="bodyStrong" tint={map.fg}>
            {title}
          </Text>
        ) : null}
        <Text variant="callout" tint={map.fg}>
          {message}
        </Text>
        {action ? (
          <Text
            variant="bodyStrong"
            tint={map.fg}
            onPress={action.onPress}
            accessibilityRole="button"
            style={styles.bannerAction}
            suppressHighlighting
          >
            {action.label} →
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: Action }) {
  return (
    <View style={styles.section}>
      <Text variant="title3" style={styles.flex}>
        {title}
      </Text>
      {action ? <Button label={action.label} variant="ghost" size="sm" onPress={action.onPress} iconRight={action.icon} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  action: { alignSelf: 'center', marginTop: spacing.sm },
  banner: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderRadius: radii.md, alignItems: 'flex-start' },
  bannerTexts: { flex: 1, gap: spacing.xs },
  bannerAction: { paddingVertical: spacing.xs, alignSelf: 'flex-start' },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  flex: { flex: 1 },
});
