import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { BADGE_META } from '@/components/learning/badges';
import { Card, IconBadge, Screen, Text } from '@/components/ui';
import { BADGE_IDS } from '@/domain/gamification';
import { useBadges } from '@/hooks/queries';
import { useLearner } from '@/providers/SessionProvider';
import { spacing } from '@/theme/tokens';

export default function BadgesScreen() {
  const { t, i18n } = useTranslation();
  const learner = useLearner();
  const badges = useBadges(learner.id);
  const earnedAt = new Map((badges.data ?? []).map((b) => [b.badgeId, b.earnedAt]));

  return (
    <Screen>
      <Text color="textSecondary">
        {earnedAt.size}/{BADGE_IDS.length}
      </Text>
      {BADGE_IDS.map((id) => {
        const date = earnedAt.get(id);
        const meta = BADGE_META[id];
        return (
          <Card key={id} variant={date ? 'default' : 'muted'} accessibilityLabel={`${t(`badges.${id}.name`)}. ${t(`badges.${id}.description`)}${date ? '' : `. ${t('badges.locked')}`}`}>
            <View style={styles.row}>
              <View style={{ opacity: date ? 1 : 0.4 }}>
                <IconBadge icon={date ? meta.icon : 'lock-closed'} tone={date ? meta.tone : 'slate'} size={52} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">{t(`badges.${id}.name`)}</Text>
                <Text variant="caption" color="textSecondary">
                  {t(`badges.${id}.description`)}
                </Text>
                <Text variant="caption" color={date ? 'success' : 'textMuted'}>
                  {date ? new Date(date).toLocaleDateString(i18n.language) : t('badges.locked')}
                </Text>
              </View>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1, gap: 2 },
});
