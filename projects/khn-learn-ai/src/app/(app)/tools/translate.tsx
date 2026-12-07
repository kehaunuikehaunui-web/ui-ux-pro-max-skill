import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { LANGUAGE_CODES, type LanguageCode, type TranslationOutput } from '@shared/contracts';

import { AiAccessBanners } from '@/components/ai/AiAccessBanners';
import { SupportCard } from '@/components/ai/SupportCard';
import { Banner, Button, Card, Chip, IconButton, Screen, Text, TextField } from '@/components/ui';
import { useToolAccess } from '@/hooks/useToolAccess';
import { speak, stopSpeaking } from '@/lib/speech';
import { useLearner } from '@/providers/SessionProvider';
import { callAi, isSupportCase } from '@/services/ai';
import { userMessage } from '@/services/errors';
import { spacing } from '@/theme/tokens';

/** Same limit as the gateway. */
const MAX_CHARS = 6000;

const isLanguageCode = (value: string): value is LanguageCode => (LANGUAGE_CODES as readonly string[]).includes(value);

export default function TranslateScreen() {
  const { t, i18n } = useTranslation();
  const learner = useLearner();
  const tool = useToolAccess(['language']);
  const uiLanguage: LanguageCode = i18n.language?.startsWith('en') ? 'en' : 'fr';
  const [source, setSource] = useState<LanguageCode | null>(null);
  const [target, setTarget] = useState<LanguageCode>(uiLanguage === 'fr' ? 'en' : 'fr');
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<(TranslationOutput & { target: LanguageCode }) | null>(null);
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      stopSpeaking();
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const languageName = (code: string) => (isLanguageCode(code) ? t(`languages.${code}`) : code);

  const chooseSource = (code: LanguageCode | null) => {
    if (running) return;
    if (code !== null && code === target) setTarget(source ?? (code === 'fr' ? 'en' : 'fr'));
    setSource(code);
  };

  const chooseTarget = (code: LanguageCode) => {
    if (running) return;
    if (code === source) setSource(target);
    setTarget(code);
  };

  const swap = () => {
    if (running || source === null) return;
    setSource(target);
    setTarget(source);
    if (result) {
      setText(result.translation.slice(0, MAX_CHARS));
      setResult(null);
    }
  };

  const run = async () => {
    const value = text.trim();
    if (!value || tool.blocked || running) return;
    stopSpeaking();
    setSpeaking(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      const res = await callAi<'translate'>({ action: 'translate', learnerId: learner.id, text: value, source, target }, { signal: controller.signal });
      setResult({ ...res.translation, target });
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setRunning(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    await Clipboard.setStringAsync(result.translation);
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1500);
  };

  const toggleSpeech = () => {
    if (!result) return;
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speak(result.translation, result.target, { onDone: () => setSpeaking(false) });
  };

  return (
    <Screen
      footer={
        <Button
          label={running ? t('tools.working') : t('tools.translate')}
          size="lg"
          icon="language-outline"
          fullWidth
          loading={running}
          disabled={!text.trim() || tool.blocked || running}
          onPress={() => void run()}
          testID="translate-run"
        />
      }
    >
      <Text color="textSecondary">{t('tools.translateSubtitle')}</Text>
      <AiAccessBanners access={tool.access} online={tool.online} configured={tool.configured} isGuest={tool.isGuest} />

      <Text variant="callout">{t('tools.sourceLanguage')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="radiogroup">
        <Chip label={t('tools.autoDetect')} role="radio" selected={source === null} onPress={() => chooseSource(null)} testID="translate-source-auto" />
        {LANGUAGE_CODES.map((code) => (
          <Chip key={code} label={t(`languages.${code}`)} role="radio" selected={source === code} onPress={() => chooseSource(code)} />
        ))}
      </ScrollView>

      <View style={styles.targetHeader}>
        <Text variant="callout" style={styles.flex}>
          {t('tools.targetLanguage')}
        </Text>
        <IconButton icon="swap-vertical" accessibilityLabel={t('tools.swapLanguages')} variant="soft" disabled={source === null || running} onPress={swap} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="radiogroup">
        {LANGUAGE_CODES.map((code) => (
          <Chip key={code} label={t(`languages.${code}`)} role="radio" selected={target === code} onPress={() => chooseTarget(code)} testID={`translate-target-${code}`} />
        ))}
      </ScrollView>

      <TextField
        label={t('tools.textToTranslate')}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={MAX_CHARS}
        editable={!running}
        helper={t('tools.characters', { count: text.length, max: MAX_CHARS })}
        style={styles.textArea}
        testID="translate-text"
      />

      {error ? isSupportCase(error) ? <SupportCard /> : <Banner tone="danger" message={userMessage(error, t)} /> : null}

      {result ? (
        <>
          <Card variant="primarySoft" testID="translate-result">
            <View style={styles.resultHeader}>
              <Text variant="bodyStrong" accessibilityRole="header" style={styles.flex}>
                {t('tools.translation')} · {languageName(result.target)}
              </Text>
              <IconButton
                icon={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
                accessibilityLabel={speaking ? t('lesson.stopListening') : t('lesson.listen')}
               
                onPress={toggleSpeech}
              />
              <IconButton icon={copied ? 'checkmark' : 'copy-outline'} accessibilityLabel={copied ? t('common.copied') : t('common.copy')} onPress={() => void copy()} />
            </View>
            <Text selectable variant="body">
              {result.translation}
            </Text>
            {source === null && result.detected_source_language ? (
              <Text variant="caption" color="textSecondary" style={styles.detected}>
                {t('tools.detected', { language: languageName(result.detected_source_language) })}
              </Text>
            ) : null}
          </Card>

          {result.notes.length > 0 ? (
            <Card>
              <Text variant="bodyStrong" accessibilityRole="header">
                {t('tools.notes')}
              </Text>
              {result.notes.map((note) => (
                <Text key={note} color="textSecondary" style={styles.item}>
                  • {note}
                </Text>
              ))}
            </Card>
          ) : null}

          {result.vocabulary.length > 0 ? (
            <Card>
              <Text variant="bodyStrong" accessibilityRole="header">
                {t('tools.vocabulary')}
              </Text>
              {result.vocabulary.map((v) => (
                <View key={`${v.source}-${v.target}`} style={styles.vocab}>
                  <Text variant="bodyStrong">
                    {v.source} → {v.target}
                  </Text>
                  {v.note ? <Text color="textSecondary">{v.note}</Text> : null}
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { gap: spacing.sm },
  targetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  textArea: { minHeight: 140, textAlignVertical: 'top' },
  resultHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.sm },
  detected: { marginTop: spacing.sm },
  item: { marginTop: spacing.xs },
  vocab: { marginTop: spacing.md, gap: spacing.xs },
});
