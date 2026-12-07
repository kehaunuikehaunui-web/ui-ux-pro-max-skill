import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily } from '@/theme/tokens';

type IconPair = [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap];

const ICONS: Record<string, IconPair> = {
  index: ['home', 'home-outline'],
  library: ['library', 'library-outline'],
  assistants: ['sparkles', 'sparkles-outline'],
  revise: ['layers', 'layers-outline'],
  profile: ['person-circle', 'person-circle-outline'],
};

const ICON_SIZE = 24;
const ICON_BOX_HEIGHT = 28; // set on the icon box below (tabBarIconStyle)
const ITEM_PADDING = 5; // the tab item's own vertical padding (expo-router bottom tabs)
const LABEL_LINE_HEIGHT = 16;
const ICON_LABEL_GAP = 2;
// Labels follow the system text size up to this factor, and the bar grows with them,
// so they are never clipped (the library's default bar is a fixed 49 pt).
const MAX_LABEL_SCALE = 1.35;

export default function TabsLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const labelHeight = Math.ceil(LABEL_LINE_HEIGHT * Math.min(Math.max(fontScale, 1), MAX_LABEL_SCALE));
  const barHeight =
    2 * ITEM_PADDING + ICON_BOX_HEIGHT + ICON_LABEL_GAP + labelHeight + StyleSheet.hairlineWidth + insets.bottom;

  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primaryText,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          height: barHeight,
          paddingTop: 0,
          paddingBottom: insets.bottom,
        },
        tabBarIconStyle: { height: ICON_BOX_HEIGHT },
        tabBarIcon: ({ focused, color }) => {
          const pair = ICONS[route.name] ?? ICONS.index;
          return <Ionicons name={focused ? pair[0] : pair[1]} size={ICON_SIZE} color={color as string} />;
        },
        tabBarLabel: ({ color, children, position }) => (
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_LABEL_SCALE}
            style={[styles.label, position === 'beside-icon' ? styles.labelBeside : styles.labelBelow, { color }]}
          >
            {children}
          </Text>
        ),
      })}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.home') }} />
      <Tabs.Screen name="library" options={{ title: t('tabs.library') }} />
      <Tabs.Screen name="assistants" options={{ title: t('tabs.assistants') }} />
      <Tabs.Screen name="revise" options={{ title: t('tabs.revise') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fontFamily.semibold, fontSize: 12, lineHeight: LABEL_LINE_HEIGHT },
  labelBelow: { marginTop: ICON_LABEL_GAP, textAlign: 'center' },
  labelBeside: { marginStart: 8 },
});
