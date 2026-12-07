import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { ASSISTANT_IDS, type AssistantId } from '@shared/contracts';

import { ChatBubble } from '@/components/ai/ChatBubble';
import { Composer, type AttachSource } from '@/components/ai/Composer';
import { Banner, Chip, ErrorState, IconBadge, IconButton, Pill, Screen, Skeleton, Text } from '@/components/ui';
import { useAssistantsStatus, useControls, useCourse } from '@/hooks/queries';
import { useChat } from '@/hooks/useChat';
import { ASSISTANT_META, assistantAccess, uploadsAllowed, type AssistantAccess } from '@/lib/assistants';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { speak, stopSpeaking } from '@/lib/speech';
import { useAppSession } from '@/providers/SessionProvider';
import { checkTotalSize, pickDocument, pickImage, type PickedAttachment } from '@/services/attachments';
import type { ChatMessage } from '@/services/chat';
import { userMessage } from '@/services/errors';
import { useSettings } from '@/stores/settings';
import { radii, spacing } from '@/theme/tokens';

type Params = { assistant?: string; courseId?: string; lessonId?: string; prefill?: string; conversationId?: string };

export default function ChatScreen() {
  const params = useLocalSearchParams<Params>();
  const { t } = useTranslation();
  const assistantId = ASSISTANT_IDS.find((a) => a === params.assistant);
  if (!assistantId) {
    return (
      <Screen>
        <ErrorState title={t('errors.notFound')} message={t('errors.notFound')} retryLabel={t('common.back')} onRetry={() => router.back()} />
      </Screen>
    );
  }
  // A different conversation is a different screen state.
  return (
    <ChatView
      key={`${assistantId}:${params.conversationId ?? 'new'}`}
      assistantId={assistantId}
      courseId={params.courseId}
      lessonId={params.lessonId}
      prefill={params.prefill}
      conversationId={params.conversationId}
    />
  );
}

const ACCESS_MESSAGES = {
  disabled: 'errors.assistantDisabled',
  ai_disabled: 'errors.aiDisabledByParent',
  not_allowed: 'errors.assistantNotAllowed',
} as const satisfies Record<Exclude<AssistantAccess, 'ok' | 'guest'>, string>;

function ChatView({
  assistantId,
  courseId,
  lessonId,
  prefill,
  conversationId,
}: {
  assistantId: AssistantId;
  courseId?: string;
  lessonId?: string;
  prefill?: string;
  conversationId?: string;
}) {
  const { t, i18n } = useTranslation();
  const { learner, isGuest, isChildMode } = useAppSession();
  const online = useOnline();
  const controls = useControls(isChildMode ? (learner?.id ?? null) : null);
  const serverStatus = useAssistantsStatus(!isGuest && online && isBackendConfigured);
  const course = useCourse(courseId ?? '');
  const name = t(`assistants.${assistantId}.name`);
  const meta = ASSISTANT_META[assistantId];

  const lesson = lessonId ? course.data?.lessons.find((l) => l.id === lessonId) : undefined;
  const context = useMemo(() => {
    if (!courseId || !course.data) return undefined;
    return {
      courseTitle: course.data.title.slice(0, 200),
      ...(lesson ? { lessonExcerpt: `${lesson.title}\n\n${lesson.content}`.slice(0, 6000) } : {}),
    };
  }, [courseId, course.data, lesson]);

  const chat = useChat({ learnerId: learner?.id ?? null, assistantId, conversationId: conversationId ?? null, context });
  const [input, setInput] = useState(prefill ?? '');
  const [attachments, setAttachments] = useState<PickedAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const atBottom = useRef(true);

  useEffect(() => () => stopSpeaking(), []);

  const access = assistantAccess({
    id: assistantId,
    isGuest,
    isChild: isChildMode,
    controls: controls.data,
    enabledOnServer: serverStatus.data?.[assistantId],
  });
  const blocked = !isBackendConfigured || access !== 'ok' || !online;
  const canUpload = uploadsAllowed(isChildMode, controls.data);
  const language = i18n.language.startsWith('en') ? 'en' : 'fr';

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || blocked || chat.pending) return;
    const picked = attachments;
    setInput('');
    setAttachments([]);
    setAttachError(null);
    atBottom.current = true;
    const result = await chat.send(message, picked);
    if (result.restore) {
      setInput((current) => current || message);
      setAttachments((current) => (current.length > 0 ? current : picked));
    }
  };

  const attach = async (source: AttachSource) => {
    setAttachError(null);
    try {
      const picked = source === 'document' ? await pickDocument() : await pickImage(source);
      if (!picked) return;
      const next = [...attachments, picked];
      checkTotalSize(next);
      setAttachments(next);
    } catch (error) {
      setAttachError(userMessage(error, t));
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 96;
  };

  const startNew = () => {
    stopSpeaking();
    setSpeakingId(null);
    if (conversationId) router.replace({ pathname: '/chat/[assistant]', params: { assistant: assistantId } });
    else chat.reset();
  };

  const onSpeak = (m: ChatMessage) => {
    setSpeakingId(m.localId);
    speak(m.text, language, { onDone: () => setSpeakingId((id) => (id === m.localId ? null : id)) });
  };

  const onStopSpeaking = () => {
    stopSpeaking();
    setSpeakingId(null);
  };

  const suggestions = t(`chat.suggestions.${assistantId}`, { returnObjects: true }) as unknown as string[];

  const header = (
    <View style={styles.headerBlock}>
      {!isBackendConfigured ? <Banner tone="warning" message={t('errors.notConfigured')} /> : null}
      {isBackendConfigured && access === 'guest' ? (
        <Banner
          tone="info"
          icon="person-add-outline"
          message={t('errors.aiAccountRequired')}
          action={{ label: t('auth.createAccount'), onPress: () => useSettings.getState().setGuestMode(false) }}
        />
      ) : null}
      {access !== 'ok' && access !== 'guest' ? <Banner tone="warning" icon="lock-closed-outline" message={t(ACCESS_MESSAGES[access])} /> : null}
      {!online && !isGuest ? <Banner tone="warning" icon="cloud-offline-outline" message={t('errors.aiOffline')} /> : null}
      {context ? (
        <View style={styles.context}>
          <Pill
            icon="book-outline"
            tone="indigo"
            label={lesson ? t('chat.contextLesson', { title: lesson.title }) : t('chat.contextCourse', { title: context.courseTitle })}
          />
        </View>
      ) : null}
    </View>
  );

  const empty = chat.loading ? (
    <View style={styles.loading}>
      <Skeleton height={56} radius={radii.lg} />
      <Skeleton height={120} radius={radii.lg} />
      <Skeleton height={56} radius={radii.lg} />
    </View>
  ) : (
    <View style={styles.empty}>
      <IconBadge icon={meta.icon} tone={meta.tone} size={72} />
      <Text variant="title2" align="center" accessibilityRole="header">
        {name}
      </Text>
      <Text color="textSecondary" align="center">
        {t(`assistants.${assistantId}.description`)}
      </Text>
      {!blocked && Array.isArray(suggestions) ? (
        <View style={styles.suggestions}>
          <Text variant="callout" color="textSecondary">
            {t('chat.emptySubtitle')}
          </Text>
          {suggestions.map((s) => (
            <Chip key={s} label={s} icon="chatbubble-ellipses-outline" onPress={() => void send(s)} />
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen
      scroll={false}
      padded={false}
      footer={
        <View style={styles.footer}>
          {chat.error ? (
            <Banner tone="danger" message={userMessage(chat.error, t)} action={{ label: t('common.close'), onPress: chat.clearError }} />
          ) : null}
          {attachError ? <Banner tone="danger" message={attachError} action={{ label: t('common.close'), onPress: () => setAttachError(null) }} /> : null}
          <Composer
            value={input}
            onChangeText={setInput}
            onSend={() => void send(input)}
            onStop={chat.stop}
            pending={chat.pending}
            disabled={blocked}
            placeholder={t('chat.placeholder')}
            attachments={attachments}
            onRemoveAttachment={(index) => setAttachments((list) => list.filter((_, i) => i !== index))}
            onAttach={canUpload ? (source) => void attach(source) : undefined}
          />
          <Text variant="caption" color="textMuted" align="center">
            {t('chat.disclaimer')}
          </Text>
        </View>
      }
    >
      <Stack.Screen
        options={{
          title: name,
          headerRight: () => (
            <View style={styles.headerActions}>
              {!isGuest ? (
                <IconButton
                  icon="time-outline"
                  accessibilityLabel={t('chat.history')}
                  onPress={() => router.push({ pathname: '/chat/history', params: { assistant: assistantId } })}
                />
              ) : null}
              <IconButton icon="create-outline" accessibilityLabel={t('chat.newConversation')} onPress={startNew} disabled={chat.messages.length === 0} />
            </View>
          ),
        }}
      />
      <FlatList
        ref={listRef}
        data={chat.messages}
        keyExtractor={(m) => m.localId}
        renderItem={({ item }) => (
          <ChatBubble
            message={item}
            assistantId={assistantId}
            assistantName={name}
            speaking={speakingId === item.localId}
            onSpeak={onSpeak}
            onStopSpeaking={onStopSpeaking}
            onReport={isGuest ? undefined : (id) => router.push({ pathname: '/report', params: { targetType: 'message', targetId: id } })}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.list}
        onScroll={onScroll}
        scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (atBottom.current) listRef.current?.scrollToEnd({ animated: false });
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID="chat-list"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, gap: spacing.xl, flexGrow: 1 },
  headerBlock: { gap: spacing.sm },
  context: { flexDirection: 'row' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  empty: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl },
  loading: { gap: spacing.lg },
  suggestions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.lg, alignItems: 'flex-start' },
  footer: { gap: spacing.sm },
});
