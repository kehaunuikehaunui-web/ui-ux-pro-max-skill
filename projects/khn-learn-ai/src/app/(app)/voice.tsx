import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { LANGUAGE_CODES, type LanguageCode } from '@shared/contracts';

import { ChatBubble } from '@/components/ai/ChatBubble';
import { Composer } from '@/components/ai/Composer';
import { Banner, Card, Chip, Icon, IconBadge, IconButton, PressableScale, Screen, Text, ToggleRow } from '@/components/ui';
import { useAssistantsStatus, useControls } from '@/hooks/queries';
import { useChat } from '@/hooks/useChat';
import { assistantAccess } from '@/lib/assistants';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { SPEECH_LOCALES, isSpeechRecognitionAvailable, speak, speechRecognition, stopSpeaking } from '@/lib/speech';
import { useAppSession } from '@/providers/SessionProvider';
import type { ChatMessage } from '@/services/chat';
import { userMessage } from '@/services/errors';
import { useSettings } from '@/stores/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

const MIC_SIZE = 88;

function MicButton({ listening, disabled, onPress, label }: { listening: boolean; disabled: boolean; onPress: () => void; label: string }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (listening && !reduceMotion) pulse.value = withRepeat(withTiming(1.25, { duration: 900 }), -1, true);
    else {
      cancelAnimation(pulse);
      pulse.value = withTiming(1, { duration: 160 });
    }
  }, [listening, reduceMotion, pulse]);

  const halo = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }], opacity: listening ? 0.35 : 0 }));

  return (
    <View style={styles.micWrap}>
      <Animated.View pointerEvents="none" style={[styles.halo, { backgroundColor: colors.primary }, halo]} />
      <PressableScale
        onPress={onPress}
        disabled={disabled}
        haptic
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: listening }}
        style={[styles.mic, { backgroundColor: listening ? colors.danger : colors.primary, opacity: disabled ? 0.5 : 1 }]}
        testID="voice-mic"
      >
        <Icon name={listening ? 'stop' : 'mic'} size={38} tint={colors.onPrimary} />
      </PressableScale>
    </View>
  );
}

export default function VoiceScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { learner, isGuest, isChildMode } = useAppSession();
  const online = useOnline();
  const controls = useControls(isChildMode ? (learner?.id ?? null) : null);
  const serverStatus = useAssistantsStatus(!isGuest && online && isBackendConfigured);
  const uiLanguage: LanguageCode = i18n.language.startsWith('en') ? 'en' : 'fr';

  const [practice, setPractice] = useState<LanguageCode>(uiLanguage);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const [sttAvailable] = useState(() => isSpeechRecognitionAvailable());
  const heard = useRef('');
  const recognitionFailed = useRef(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const atBottom = useRef(true);

  const context = useMemo(() => ({ practiceLanguage: practice }), [practice]);
  const chat = useChat({ learnerId: learner?.id ?? null, assistantId: 'voice', context });

  const access = assistantAccess({ id: 'voice', isGuest, isChild: isChildMode, controls: controls.data, enabledOnServer: serverStatus.data?.voice });
  const blocked = !isBackendConfigured || access !== 'ok' || !online;
  const lastAssistant = chat.messages.findLast((m) => m.role === 'assistant');

  const submit = async (text: string) => {
    const message = text.trim();
    if (!message || blocked || chat.pending) return;
    setTranscript('');
    setInput('');
    atBottom.current = true;
    const result = await chat.send(message);
    if (result.restore) {
      setInput(message);
      setTyping(true);
    }
    if (result.reply && autoSpeak && !result.reply.support && result.reply.text) {
      setSpeakingId('last');
      speak(result.reply.text, practice, { onDone: () => setSpeakingId((id) => (id === 'last' ? null : id)) });
    }
  };

  const onRecognitionEnd = useEffectEvent(() => {
    setListening(false);
    const text = heard.current.trim();
    heard.current = '';
    if (text && !recognitionFailed.current) void submit(text);
  });

  const onRecognitionError = useEffectEvent((code: string) => {
    recognitionFailed.current = true;
    setListening(false);
    if (code === 'aborted') return;
    if (code === 'no-speech' || code === 'speech-timeout') setVoiceError(t('voice.noSpeech'));
    else if (code === 'not-allowed' || code === 'service-not-allowed') setVoiceError(t('voice.permissionDenied'));
    else setVoiceError(t('voice.recognitionError'));
  });

  useEffect(() => {
    const mod = speechRecognition();
    if (!mod || !sttAvailable) return;
    const subscriptions = [
      mod.addListener('start', () => setListening(true)),
      mod.addListener('result', (event) => {
        const text = event.results[0]?.transcript ?? '';
        heard.current = text;
        setTranscript(text);
      }),
      mod.addListener('end', () => onRecognitionEnd()),
      mod.addListener('error', (event) => onRecognitionError(event.error)),
    ];
    return () => {
      subscriptions.forEach((s) => s.remove());
      try {
        mod.abort();
      } catch {
        // Nothing was running.
      }
    };
  }, [sttAvailable]);

  useEffect(() => () => stopSpeaking(), []);

  const toggleListening = async () => {
    const mod = speechRecognition();
    if (!mod) return;
    if (listening) {
      mod.stop();
      return;
    }
    stopSpeaking();
    setSpeakingId(null);
    setVoiceError(null);
    const permission = await mod.requestPermissionsAsync();
    if (!permission.granted) {
      setVoiceError(t('voice.permissionDenied'));
      return;
    }
    heard.current = '';
    recognitionFailed.current = false;
    setTranscript('');
    mod.start({ lang: SPEECH_LOCALES[practice], interimResults: true, continuous: false, addsPunctuation: true });
  };

  const onSpeak = (m: ChatMessage) => {
    setSpeakingId(m.localId);
    speak(m.text, practice, { onDone: () => setSpeakingId((id) => (id === m.localId ? null : id)) });
  };

  const onStopSpeaking = () => {
    stopSpeaking();
    setSpeakingId(null);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 96;
  };

  const status = listening
    ? t('voice.listening')
    : chat.pending
      ? t('chat.thinking', { name: t('assistants.voice.name') })
      : speakingId
        ? t('voice.speaking')
        : t('voice.tapToTalk');

  const suggestions = t('chat.suggestions.voice', { returnObjects: true }) as unknown as string[];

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
      {access === 'disabled' ? <Banner tone="warning" message={t('errors.assistantDisabled')} /> : null}
      {access === 'ai_disabled' ? <Banner tone="warning" message={t('errors.aiDisabledByParent')} /> : null}
      {access === 'not_allowed' ? <Banner tone="warning" message={t('errors.assistantNotAllowed')} /> : null}
      {!online && !isGuest ? <Banner tone="warning" icon="cloud-offline-outline" message={t('errors.aiOffline')} /> : null}
      {!sttAvailable ? <Banner tone="info" icon="mic-off-outline" message={t('voice.notAvailable')} /> : null}
      <Text variant="callout" color="textSecondary">
        {t('voice.practiceLanguage')}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.languages} accessibilityRole="radiogroup">
        {LANGUAGE_CODES.map((code) => (
          <Chip key={code} label={t(`languages.${code}`)} role="radio" selected={practice === code} onPress={() => setPractice(code)} testID={`voice-lang-${code}`} />
        ))}
      </ScrollView>
      <Card padding="md">
        <ToggleRow label={t('voice.autoSpeak')} value={autoSpeak} onValueChange={setAutoSpeak} testID="voice-autospeak" />
      </Card>
    </View>
  );

  const empty = (
    <View style={styles.empty}>
      <IconBadge icon="mic-outline" tone="rose" size={72} />
      <Text variant="title2" align="center" accessibilityRole="header">
        {t('voice.title')}
      </Text>
      <Text color="textSecondary" align="center">
        {t('voice.subtitle')}
      </Text>
      {!blocked && Array.isArray(suggestions) ? (
        <View style={styles.suggestions}>
          {suggestions.map((s) => (
            <Chip key={s} label={s} icon="chatbubble-ellipses-outline" onPress={() => void submit(s)} />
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
          {chat.error ? <Banner tone="danger" message={userMessage(chat.error, t)} action={{ label: t('common.close'), onPress: chat.clearError }} /> : null}
          {voiceError ? <Banner tone="warning" message={voiceError} action={{ label: t('common.close'), onPress: () => setVoiceError(null) }} /> : null}
          {listening || transcript ? (
            <Text variant="callout" color="textSecondary" align="center" accessibilityLiveRegion="polite" testID="voice-transcript">
              {transcript ? `${t('voice.heard')} « ${transcript} »` : t('voice.listening')}
            </Text>
          ) : null}
          {sttAvailable ? (
            <View style={styles.controls}>
              <IconButton
                icon={typing ? 'mic-outline' : 'create-outline'}
                variant="soft"
                accessibilityLabel={t('voice.typeMessage')}
                onPress={() => setTyping((v) => !v)}
                testID="voice-toggle-typing"
              />
              {chat.pending ? (
                <View style={styles.micWrap}>
                  <PressableScale
                    onPress={chat.stop}
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.stop')}
                    style={[styles.mic, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <ActivityIndicator color={colors.primaryText} />
                  </PressableScale>
                </View>
              ) : (
                <MicButton
                  listening={listening}
                  disabled={blocked}
                  onPress={() => void toggleListening()}
                  label={listening ? t('voice.stopListening') : t('voice.tapToTalk')}
                />
              )}
              <IconButton
                icon="volume-mute-outline"
                variant="soft"
                accessibilityLabel={t('chat.stopSpeaking')}
                onPress={onStopSpeaking}
                disabled={!speakingId}
                testID="voice-stop-speaking"
              />
            </View>
          ) : null}
          <Text variant="caption" color="textSecondary" align="center">
            {status}
          </Text>
          {typing || !sttAvailable ? (
            <Composer
              value={input}
              onChangeText={setInput}
              onSend={() => void submit(input)}
              onStop={chat.stop}
              pending={chat.pending}
              disabled={blocked}
              placeholder={t('chat.placeholder')}
              attachments={[]}
              onRemoveAttachment={() => undefined}
            />
          ) : null}
        </View>
      }
    >
      <FlatList
        ref={listRef}
        data={chat.messages}
        keyExtractor={(m) => m.localId}
        renderItem={({ item }) => (
          <ChatBubble
            message={item}
            assistantId="voice"
            assistantName={t('assistants.voice.name')}
            speaking={speakingId === item.localId || (speakingId === 'last' && item === lastAssistant)}
            onSpeak={onSpeak}
            onStopSpeaking={onStopSpeaking}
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
        testID="voice-list"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, gap: spacing.xl, flexGrow: 1 },
  headerBlock: { gap: spacing.sm },
  languages: { gap: spacing.sm },
  empty: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.lg },
  suggestions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.md, alignItems: 'flex-start' },
  footer: { gap: spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xl },
  micWrap: { width: MIC_SIZE + 24, height: MIC_SIZE + 24, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: MIC_SIZE, height: MIC_SIZE, borderRadius: MIC_SIZE / 2 },
  mic: { width: MIC_SIZE, height: MIC_SIZE, borderRadius: MIC_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
});
