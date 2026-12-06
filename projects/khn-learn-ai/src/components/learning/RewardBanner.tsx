import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Banner } from '@/components/ui';
import type { Reward } from '@/services/learning';

/** XP gained, daily goal reached and newly unlocked badges. */
export function RewardBanner({ reward }: { reward: Reward }) {
  const { t } = useTranslation();
  if (reward.xp <= 0 && reward.badges.length === 0) return null;
  return (
    <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
      {reward.xp > 0 ? <Banner tone="success" icon="star" message={t('quiz.xpEarned', { xp: reward.xp })} /> : null}
      {reward.goalReached ? <Banner tone="success" icon="flag" message={t('home.goalReached')} /> : null}
      {reward.badges.map((b) => (
        <Banner key={b} tone="info" icon="ribbon" message={t('badges.unlocked', { name: t(`badges.${b}.name`) })} />
      ))}
    </View>
  );
}
