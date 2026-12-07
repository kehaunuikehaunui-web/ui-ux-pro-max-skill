import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, TextInput, View, type TextInputKeyPressEvent } from 'react-native';

import { Chip, Icon, IconButton, Text } from '@/components/ui';
import type { PickedAttachment } from '@/services/attachments';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily, radii, spacing } from '@/theme/tokens';

export type AttachSource = 'library' | 'camera' | 'document';

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  pending: boolean;
  disabled?: boolean;
  placeholder: string;
  attachments: PickedAttachment[];
  onRemoveAttachment: (index: number) => void;
  /** Undefined hides the attach button (uploads not allowed). */
  onAttach?: (source: AttachSource) => void;
  maxAttachments?: number;
};

const MAX_LENGTH = 8000;

export function Composer({
  value,
  onChangeText,
  onSend,
  onStop,
  pending,
  disabled = false,
  placeholder,
  attachments,
  onRemoveAttachment,
  onAttach,
  maxAttachments = 3,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const canSend = !disabled && !pending && value.trim().length > 0;
  const canAttach = !!onAttach && !disabled && attachments.length < maxAttachments;

  const onKeyPress =
    Platform.OS === 'web'
      ? (e: TextInputKeyPressEvent) => {
          const ev = e.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & { shiftKey?: boolean };
          if (ev.key === 'Enter' && !ev.shiftKey) {
            e.preventDefault();
            if (canSend) onSend();
          }
        }
      : undefined;

  const pick = (source: AttachSource) => {
    setMenuOpen(false);
    onAttach?.(source);
  };

  return (
    <View style={styles.wrapper}>
      {attachments.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.attachments}>
          {attachments.map((a, i) => (
            <View key={`${a.label}-${i}`} style={[styles.attachment, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              {a.previewUri ? (
                <Image source={{ uri: a.previewUri }} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors />
              ) : (
                <Icon name={a.attachment.kind === 'pdf' ? 'document-text-outline' : 'document-outline'} size={22} color="textSecondary" />
              )}
              <Text variant="caption" numberOfLines={1} style={styles.attachmentLabel}>
                {a.label}
              </Text>
              <IconButton icon="close" size={36} accessibilityLabel={`${t('chat.removeAttachment')} : ${a.label}`} onPress={() => onRemoveAttachment(i)} />
            </View>
          ))}
        </ScrollView>
      ) : null}

      {menuOpen && canAttach ? (
        <View style={styles.menu}>
          <Chip icon="image-outline" label={t('chat.attachImage')} onPress={() => pick('library')} testID="attach-library" />
          {Platform.OS !== 'web' ? <Chip icon="camera-outline" label={t('chat.takePhoto')} onPress={() => pick('camera')} testID="attach-camera" /> : null}
          <Chip icon="document-attach-outline" label={t('chat.attachDocument')} onPress={() => pick('document')} testID="attach-document" />
        </View>
      ) : null}

      <View style={styles.row}>
        {onAttach ? (
          <IconButton
            icon={menuOpen ? 'close' : 'add'}
            variant="soft"
            accessibilityLabel={t('chat.attach')}
            disabled={!canAttach}
            onPress={() => setMenuOpen((o) => !o)}
            testID="chat-attach"
          />
        ) : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={MAX_LENGTH}
          editable={!disabled}
          onKeyPress={onKeyPress}
          accessibilityLabel={placeholder}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.borderStrong, opacity: disabled ? 0.6 : 1 },
          ]}
          testID="chat-input"
        />
        {pending ? (
          <IconButton icon="stop" variant="filled" accessibilityLabel={t('chat.stop')} onPress={onStop} testID="chat-stop" />
        ) : (
          <IconButton icon="arrow-up" variant="filled" accessibilityLabel={t('chat.sendMessage')} disabled={!canSend} onPress={onSend} testID="chat-send" />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  attachments: { gap: spacing.sm },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 240,
  },
  attachmentLabel: { flexShrink: 1 },
  thumb: { width: 36, height: 36, borderRadius: radii.xs },
  menu: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 160,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    fontFamily: fontFamily.regular,
    fontSize: 16,
    lineHeight: 22,
  },
});
