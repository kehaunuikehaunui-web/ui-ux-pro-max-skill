import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconBadge, Text } from '@/components/ui';
import { useControls, useUsageToday } from '@/hooks/queries';
import { useAppSession } from '@/providers/SessionProvider';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

import { PinPad } from './PinPad';

/**
 * Covers the app once a child profile has used its daily time (parental
 * control `daily_minutes_limit`). Only the parent code lifts it, by leaving
 * child mode.
 */
export function TimeLimitGate() {
  const { learner, isChildMode, selfLearner } = useAppSession();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const controls = useControls(isChildMode ? (learner?.id ?? null) : null);
  const usage = useUsageToday(isChildMode ? (learner?.id ?? null) : null);
  const limit = controls.data?.dailyMinutesLimit ?? null;

  if (!isChildMode || !limit || (usage.data ?? 0) < limit * 60) return null;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, zIndex: 100 }]} accessibilityViewIsModal>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xl }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.center}>
            <IconBadge icon="moon-outline" tone="violet" size={72} />
            <Text variant="title2" align="center" accessibilityRole="header">
              {t('parental.timeUpTitle')}
            </Text>
            <Text align="center" color="textSecondary">
              {t('parental.timeUpText', { minutes: limit })}
            </Text>
          </View>
          <Text variant="caption" color="textSecondary" align="center">
            {t('parental.timeUpParent')}
          </Text>
          <PinPad
            submitLabel={t('parental.exitChildMode')}
            onSuccess={() => {
              if (selfLearner) useSession.getState().setActiveLearner(selfLearner.id);
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, gap: spacing.lg, maxWidth: 480, width: '100%', alignSelf: 'center' },
  center: { alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
});
