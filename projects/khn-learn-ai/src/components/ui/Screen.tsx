import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, type ReactElement, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { layout, spacing } from '@/theme/tokens';

type Props = {
  children: ReactNode;
  /** Scrollable content (default true). */
  scroll?: boolean;
  /** Apply the top safe-area inset (screens without a navigation header). */
  insetTop?: boolean;
  /** Apply the bottom safe-area inset (screens without a tab bar). */
  insetBottom?: boolean;
  padded?: boolean;
  maxWidth?: number;
  /** Sticky bottom area (actions), kept above the keyboard. */
  footer?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Screen({
  children,
  scroll = true,
  insetTop = false,
  insetBottom = false,
  padded = true,
  maxWidth = layout.maxContentWidth,
  footer,
  refreshControl,
  contentStyle,
  testID,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Screens under a navigation header: the keyboard offset must include it (iOS).
  const headerHeight = useContext(HeaderHeightContext) ?? 0;

  const inner = [
    styles.inner,
    { maxWidth, paddingHorizontal: padded ? spacing.lg : 0 },
    contentStyle,
  ];

  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        { paddingTop: (insetTop ? insets.top : 0) + spacing.lg, paddingBottom: spacing.xxxl + (insetBottom && !footer ? insets.bottom : 0) },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={refreshControl}
      showsVerticalScrollIndicator={false}
    >
      <View style={inner}>{children}</View>
    </ScrollView>
  ) : (
    <View style={[styles.fill, { paddingTop: insetTop ? insets.top : 0 }]}>
      <View style={[inner, styles.fill]}>{children}</View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      testID={testID}
      style={[styles.fill, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
      {body}
      {footer ? (
        <View
          style={[
            styles.footer,
            { borderTopColor: colors.border, backgroundColor: colors.background, paddingBottom: spacing.md + insets.bottom },
          ]}
        >
          <View style={[styles.inner, { maxWidth, paddingHorizontal: padded ? spacing.lg : 0 }]}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  inner: { width: '100%', alignSelf: 'center', gap: spacing.lg },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
});
