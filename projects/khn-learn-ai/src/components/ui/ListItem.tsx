import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ToneKey } from '@/theme/themes';
import { spacing, touchTarget } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { IconBadge } from './IconBadge';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

type Props = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  tone?: ToneKey;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  accessibilityHint?: string;
  testID?: string;
};

export function ListItem({ title, subtitle, icon, tone = 'indigo', right, onPress, chevron = !!onPress, destructive, accessibilityHint, testID }: Props) {
  const content = (
    <>
      {icon ? <IconBadge icon={icon} tone={destructive ? 'red' : tone} size={40} /> : null}
      <View style={styles.texts}>
        <Text variant="bodyStrong" color={destructive ? 'danger' : 'text'} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color="textSecondary" numberOfLines={3}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon name="chevron-forward" size={20} color="textMuted" /> : null}
    </>
  );
  if (!onPress) {
    return (
      <View testID={testID} style={styles.row}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      pressedScale={0.99}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      style={styles.row}
    >
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touchTarget + 8, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  texts: { flex: 1, gap: 2 },
});
