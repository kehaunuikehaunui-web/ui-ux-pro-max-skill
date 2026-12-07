import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { ASSISTANT_IDS, type AssistantId } from '@shared/contracts';

import { Banner, Card, Chip, EmptyState, ErrorState, IconButton, ListItem, Screen, Skeleton } from '@/components/ui';
import { useConversations } from '@/hooks/queries';
import { ASSISTANT_META } from '@/lib/assistants';
import { confirmAsync } from '@/lib/dialogs';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';
import { deleteConversation } from '@/services/chat';
import { userMessage } from '@/services/errors';
import { radii, spacing } from '@/theme/tokens';

export default function ChatHistoryScreen() {
  const params = useLocalSearchParams<{ assistant?: string }>();
  const { t, i18n } = useTranslation();
  const { learner, isGuest } = useAppSession();
  const online = useOnline();
  const [filter, setFilter] = useState<AssistantId | undefined>(ASSISTANT_IDS.find((a) => a === params.assistant));
  const [error, setError] = useState<string | null>(null);
  const enabled = online && !isGuest && isBackendConfigured;
  const conversations = useConversations(learner?.id ?? null, filter, enabled);

  const remove = async (id: string) => {
    const ok = await confirmAsync({
      title: t('chat.deleteConversation'),
      message: t('chat.deleteConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await deleteConversation(id);
    } catch (e) {
      setError(userMessage(e, t));
    }
  };

  if (isGuest) {
    return (
      <Screen>
        <Banner tone="info" message={t('errors.aiAccountRequired')} />
      </Screen>
    );
  }

  const items = conversations.data ?? [];
  return (
    <Screen refreshControl={<RefreshControl refreshing={conversations.isRefetching} onRefresh={() => void conversations.refetch()} />}>
      {!online ? <Banner tone="warning" icon="cloud-offline-outline" message={t('errors.aiOffline')} /> : null}
      {error ? <Banner tone="danger" message={error} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} accessibilityRole="radiogroup">
        <Chip label={t('common.all')} role="radio" selected={!filter} onPress={() => setFilter(undefined)} />
        {ASSISTANT_IDS.map((a) => (
          <Chip key={a} label={t(`assistants.${a}.name`)} role="radio" selected={filter === a} onPress={() => setFilter(a)} />
        ))}
      </ScrollView>

      {conversations.isPending && enabled ? (
        <View style={styles.loading}>
          <Skeleton height={64} radius={radii.md} />
          <Skeleton height={64} radius={radii.md} />
          <Skeleton height={64} radius={radii.md} />
        </View>
      ) : conversations.isError ? (
        <ErrorState title={t('errors.generic')} message={userMessage(conversations.error, t)} retryLabel={t('common.retry')} onRetry={() => void conversations.refetch()} />
      ) : items.length === 0 ? (
        enabled ? <EmptyState icon="chatbubbles-outline" title={t('chat.noHistory')} /> : null
      ) : (
        <Card padding="sm">
          {items.map((c) => {
            const meta = ASSISTANT_META[c.assistantId];
            return (
              <ListItem
                key={c.id}
                icon={meta.icon}
                tone={meta.tone}
                title={c.title || t('chat.newConversation')}
                subtitle={`${t(`assistants.${c.assistantId}.name`)} · ${new Date(c.updatedAt).toLocaleDateString(i18n.language)}`}
                onPress={() => router.push({ pathname: '/chat/[assistant]', params: { assistant: c.assistantId, conversationId: c.id } })}
                chevron={false}
                right={<IconButton icon="trash-outline" size={40} accessibilityLabel={`${t('chat.deleteConversation')} : ${c.title}`} onPress={() => void remove(c.id)} />}
              />
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { gap: spacing.sm },
  loading: { gap: spacing.sm },
});
