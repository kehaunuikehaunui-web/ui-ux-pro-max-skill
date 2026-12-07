import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Button, Icon, Text, type IconName } from '@/components/ui';
import { getDb } from '@/db/client';
import { ensureGuestLearner } from '@/db/people';
import { isBackendConfigured } from '@/lib/env';
import { queryClient } from '@/lib/query';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { layout, radii, spacing } from '@/theme/tokens';

import brandMark from '../../../assets/images/brand-mark.png';

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [starting, setStarting] = useState(false);

  const features: { icon: IconName; label: string }[] = [
    { icon: 'sparkles', label: t('auth.featureTutors') },
    { icon: 'cloud-offline', label: t('auth.featureOffline') },
    { icon: 'shield-checkmark', label: t('auth.featureFamily') },
  ];

  const continueAsGuest = async () => {
    setStarting(true);
    try {
      const learner = await ensureGuestLearner(getDb(), { displayName: t('learners.me'), birthYear: 0, level: 'college' });
      useSession.getState().setActiveLearner(learner.id);
      useSettings.getState().setGuestMode(true);
      await queryClient.invalidateQueries({ queryKey: ['learners'] });
    } finally {
      setStarting(false);
    }
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <LinearGradient
        colors={[colors.heroStart, colors.heroEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, { paddingTop: insets.top + spacing.xxl }]}
      >
        <View style={styles.inner}>
          <View style={styles.logo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Image source={brandMark} style={styles.mark} contentFit="contain" />
          </View>
          <Text variant="overline" tint={colors.onHeroMuted}>
            {t('common.appName')}
          </Text>
          <Text variant="display" tint={colors.onHero} accessibilityRole="header">
            {t('auth.welcomeTitle')}
          </Text>
          <Text variant="body" tint={colors.onHeroMuted}>
            {t('auth.welcomeSubtitle')}
          </Text>
        </View>
      </LinearGradient>

      <View style={[styles.inner, styles.body, { paddingBottom: insets.bottom + spacing.xl }]}>
        <View style={styles.features}>
          {features.map((f) => (
            <View key={f.icon} style={styles.feature}>
              <View style={[styles.featureIcon, { backgroundColor: colors.primarySoft }]}>
                <Icon name={f.icon} size={20} tint={colors.onPrimarySoft} />
              </View>
              <Text variant="bodyStrong" style={styles.fill}>
                {f.label}
              </Text>
            </View>
          ))}
        </View>

        {!isBackendConfigured ? <Banner tone="warning" message={t('errors.notConfigured')} /> : null}

        <View style={styles.actions}>
          {isBackendConfigured ? (
            <>
              <Button label={t('auth.createAccount')} size="lg" fullWidth onPress={() => router.push('/sign-up')} testID="welcome-sign-up" />
              <Button label={t('auth.signIn')} variant="secondary" size="lg" fullWidth onPress={() => router.push('/sign-in')} testID="welcome-sign-in" />
            </>
          ) : null}
          <Button
            label={t('auth.continueOffline')}
            variant={isBackendConfigured ? 'ghost' : 'primary'}
            size="lg"
            fullWidth
            loading={starting}
            onPress={continueAsGuest}
            testID="welcome-guest"
          />
          <Text variant="caption" color="textSecondary" align="center">
            {t('auth.offlineModeNote')}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hero: { paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg, borderBottomLeftRadius: radii.xl, borderBottomRightRadius: radii.xl },
  inner: { width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', gap: spacing.md },
  logo: { width: 60, height: 60, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  mark: { width: 44, height: 44 },
  body: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, justifyContent: 'space-between', gap: spacing.xl },
  features: { gap: spacing.md },
  feature: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  featureIcon: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: spacing.sm },
});
