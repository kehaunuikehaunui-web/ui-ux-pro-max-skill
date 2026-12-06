import { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily, radii, spacing, touchTarget } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { Text } from './Text';

export type TextFieldHandle = ComponentRef<typeof TextInput>;

type Props = TextInputProps & {
  label: string;
  error?: string | null;
  helper?: string;
  icon?: IconName;
  /** Shows a show/hide toggle for passwords. */
  secure?: boolean;
  showLabel?: string;
  hideLabel?: string;
};

export const TextField = forwardRef<TextFieldHandle, Props>(function TextField(
  { label, error, helper, icon, secure, showLabel = 'Afficher', hideLabel = 'Masquer', multiline, style, ...rest },
  ref,
) {
  const { colors, textScale } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.borderStrong;

  return (
    <View style={styles.wrapper}>
      <Text variant="callout" color="text">
        {label}
      </Text>
      <View
        style={[
          styles.field,
          {
            borderColor,
            borderWidth: focused || error ? 2 : 1.5,
            backgroundColor: colors.surface,
            minHeight: multiline ? 120 : touchTarget + 4,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        {icon ? (
          <View style={multiline ? styles.iconTop : undefined}>
            <Icon name={icon} size={20} color="textMuted" />
          </View>
        ) : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? helper}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={secure ? hidden : undefined}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          maxFontSizeMultiplier={2}
          {...rest}
          style={[
            styles.input,
            {
              color: colors.text,
              fontFamily: fontFamily.regular,
              fontSize: Math.round(16 * textScale),
              paddingVertical: multiline ? spacing.md : spacing.sm,
            },
            style,
          ]}
        />
        {secure ? (
          <IconButton
            icon={hidden ? 'eye-outline' : 'eye-off-outline'}
            accessibilityLabel={hidden ? showLabel : hideLabel}
            onPress={() => setHidden((h) => !h)}
            size={40}
          />
        ) : null}
      </View>
      {error ? (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <Icon name="alert-circle" size={16} color="danger" />
          <Text variant="caption" color="danger" style={styles.flex}>
            {error}
          </Text>
        </View>
      ) : helper ? (
        <Text variant="caption" color="textMuted">
          {helper}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs + 2 },
  field: {
    flexDirection: 'row',
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  iconTop: { paddingTop: spacing.md },
  input: { flex: 1, minHeight: 44 },
  message: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  flex: { flex: 1 },
});
