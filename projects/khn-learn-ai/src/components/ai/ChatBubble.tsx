import * as Clipboard from 'expo-clipboard';
import { memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { AssistantId } from '@shared/contracts';

import { Icon, IconBadge, IconButton, Markdown, Text, type IconName } from '@/components/ui';
import { ASSISTANT_META } from '@/lib/assistants';
import { markdownToPlainText } from '@/lib/markdown';
import type { AttachmentMeta, ChatMessage } from '@/services/chat';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

import { SupportCard } from './SupportCard';

const ATTACHMENT_ICONS: Record<AttachmentMeta['kind'], IconName> = {
  image: 'image-outline',
  pdf: 'document-text-outline',
  text: 'document-outline',
};

type Props = {
  message: ChatMessage;
  assistantId: AssistantId;
  assistantName: string;
  speaking: boolean;
  onSpeak: (message: ChatMessage) => void;
  onStopSpeaking: () => void;
  onReport?: (serverId: string) => void;
};

function AttachmentList({ items, tint }: { items: AttachmentMeta[]; tint: string }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <View style={styles.attachments}>
      {items.map((a, i) => (
        <View key={`${a.kind}-${i}`} style={styles.attachment}>
          <Icon name={ATTACHMENT_ICONS[a.kind]} size={16} tint={tint} />
          <Text variant="caption" tint={tint} numberOfLines={1} style={styles.attachmentLabel}>
            {a.name ?? t(`chat.attachmentKinds.${a.kind}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function ChatBubbleView({ message, assistantId, assistantName, speaking, onSpeak, onStopSpeaking, onReport }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  if (message.role === 'user') {
    return (
      <View style={styles.userRow} accessible accessibilityLabel={`${t('chat.you')} : ${message.text}`}>
        <View style={[styles.userBubble, { backgroundColor: colors.primary }]}>
          <AttachmentList items={message.attachments} tint={colors.onPrimary} />
          <Text tint={colors.onPrimary} selectable>
            {message.text}
          </Text>
        </View>
      </View>
    );
  }

  if (message.support) return <SupportCard />;

  const meta = ASSISTANT_META[assistantId];
  const streaming = message.status === 'streaming';
  const notice =
    message.notice === 'moderation'
      ? t('chat.moderatedNotice')
      : message.notice === 'refusal'
        ? t('chat.refusalNotice')
        : message.status === 'stopped'
          ? t('chat.stoppedNotice')
          : message.status === 'error'
            ? t('chat.incompleteNotice')
            : null;

  const copy = async () => {
    await Clipboard.setStringAsync(markdownToPlainText(message.text));
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <View style={styles.assistantRow}>
      <IconBadge icon={meta.icon} tone={meta.tone} size={32} />
      <View style={styles.assistantBody}>
        <Text variant="caption" color="textSecondary">
          {assistantName}
        </Text>
        {message.text.length === 0 && streaming ? (
          <View style={styles.thinking} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.primaryText} />
            <Text variant="callout" color="textSecondary">
              {t('chat.thinking', { name: assistantName })}
            </Text>
          </View>
        ) : (
          <Markdown source={message.text} />
        )}
        {notice ? (
          <View style={styles.notice}>
            <Icon name="information-circle-outline" size={16} color="textMuted" />
            <Text variant="caption" color="textMuted" style={styles.flex}>
              {notice}
            </Text>
          </View>
        ) : null}
        {!streaming && message.text.length > 0 ? (
          <View style={styles.actions}>
            <IconButton
              icon={copied ? 'checkmark' : 'copy-outline'}
              size={40}
              accessibilityLabel={copied ? t('common.copied') : t('chat.copy')}
              onPress={() => void copy()}
            />
            <IconButton
              icon={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
              size={40}
              accessibilityLabel={speaking ? t('chat.stopSpeaking') : t('chat.speak')}
              onPress={() => (speaking ? onStopSpeaking() : onSpeak(message))}
            />
            {onReport && message.serverId ? (
              <IconButton icon="flag-outline" size={40} accessibilityLabel={t('chat.report')} onPress={() => onReport(message.serverId as string)} />
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export const ChatBubble = memo(ChatBubbleView);

const styles = StyleSheet.create({
  userRow: { alignItems: 'flex-end' },
  userBubble: { maxWidth: '88%', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.lg, borderBottomRightRadius: radii.xs, gap: spacing.sm },
  assistantRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  assistantBody: { flex: 1, gap: spacing.xs, minWidth: 0 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.xs, marginLeft: -spacing.sm },
  attachments: { gap: spacing.xs },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  attachmentLabel: { flexShrink: 1 },
  flex: { flex: 1 },
});
