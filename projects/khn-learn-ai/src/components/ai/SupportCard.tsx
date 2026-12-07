import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { Card, IconBadge, ListItem, Text } from '@/components/ui';
import { spacing } from '@/theme/tokens';

const NUMBERS_FR = ['3114', '119', '112'] as const;
const NUMBERS_EN = ['112', '3114', '119'] as const;

/** Help resources shown instead of an AI answer when a young learner expresses distress. */
export function SupportCard() {
  const { t, i18n } = useTranslation();
  const numbers = i18n.language.startsWith('fr') ? NUMBERS_FR : NUMBERS_EN;
  return (
    <Card testID="support-card" accessibilityLabel={t('support.title')}>
      <View style={styles.header}>
        <IconBadge icon="heart" tone="rose" />
        <Text variant="title3" accessibilityRole="header" style={styles.flex}>
          {t('support.title')}
        </Text>
      </View>
      <Text style={styles.message}>{t('support.message')}</Text>
      <Text variant="callout" color="textSecondary">
        {t('support.linesTitle')}
      </Text>
      {numbers.map((n) => (
        <ListItem
          key={n}
          icon="call-outline"
          tone="rose"
          title={t(`support.line${n}`)}
          accessibilityHint={t('support.call', { number: n })}
          onPress={() => void Linking.openURL(`tel:${n}`)}
          testID={`support-call-${n}`}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  message: { marginVertical: spacing.md },
});
