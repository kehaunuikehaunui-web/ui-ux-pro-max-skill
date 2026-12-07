import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import type { Attachment, SummaryOutput } from '@shared/contracts';

import { AiAccessBanners } from '@/components/ai/AiAccessBanners';
import { SupportCard } from '@/components/ai/SupportCard';
import { Banner, Button, Card, Chip, Icon, IconButton, Markdown, SegmentedControl, Screen, Text, TextField } from '@/components/ui';
import { buildSummarySheetMarkdown } from '@/domain/revision-builders';
import { useToolAccess } from '@/hooks/useToolAccess';
import { speak, stopSpeaking } from '@/lib/speech';
import { useLearner } from '@/providers/SessionProvider';
import { callAi, isSupportCase } from '@/services/ai';
import { pickDocument, pickImage, type PickedAttachment } from '@/services/attachments';
import { userMessage } from '@/services/errors';
import { createSheetFromSummary } from '@/services/revision';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';

/** Same limit as the gateway for a text attachment. */
const MAX_TEXT = 120_000;
type Length = 'short' | 'detailed';

export default function SummarizeScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const learner = useLearner();
  const tool = useToolAccess(['teacher'], 'upload');
  const [file, setFile] = useState<PickedAttachment | null>(null);
  const [text, setText] = useState('');
  const [length, setLength] = useState<Length>('short');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [summary, setSummary] = useState<SummaryOutput | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      stopSpeaking();
    },
    [],
  );

  const hasSource = file !== null || text.trim().length > 0;
  const language = i18n.language?.startsWith('en') ? 'en' : 'fr';
  const labels = { summary: t('tools.summary'), keyPoints: t('tools.keyPoints'), glossary: t('tools.glossary') };

  const pick = async (source: 'document' | 'library' | 'camera') => {
    setError(null);
    try {
      const picked = source === 'document' ? await pickDocument() : await pickImage(source);
      if (picked) setFile(picked);
    } catch (e) {
      setError(e);
    }
  };

  const run = async () => {
    if (!hasSource || tool.blocked || running) return;
    const attachment: Attachment = file ? file.attachment : { kind: 'text', text: text.trim().slice(0, MAX_TEXT) };
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      const res = await callAi<'document.summarize'>({ action: 'document.summarize', learnerId: learner.id, length, attachment }, { signal: controller.signal });
      setSummary(res.summary);
      setSheetId(null);
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setRunning(false);
    }
  };

  const save = async () => {
    if (!summary || saving) return;
    setSaving(true);
    try {
      setSheetId(await createSheetFromSummary(learner, summary, t));
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const toggleSpeech = () => {
    if (!summary) return;
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speak(buildSummarySheetMarkdown(summary, labels), language, { onDone: () => setSpeaking(false) });
  };

  const reset = () => {
    stopSpeaking();
    setSpeaking(false);
    setSummary(null);
    setSheetId(null);
    setError(null);
    setFile(null);
    setText('');
  };

  const errorView = error ? isSupportCase(error) ? <SupportCard /> : <Banner tone="danger" message={userMessage(error, t)} /> : null;

  if (summary) {
    return (
      <Screen
        footer={
          <View style={styles.footer}>
            {sheetId ? (
              <Button label={t('tools.openSheet')} size="lg" icon="document-text-outline" fullWidth onPress={() => router.push(`/sheet/${sheetId}`)} testID="summary-open-sheet" />
            ) : (
              <Button label={t('tools.saveAsSheet')} size="lg" icon="bookmark-outline" fullWidth loading={saving} onPress={() => void save()} testID="summary-save" />
            )}
            <Button label={t('tools.newSummary')} variant="secondary" fullWidth onPress={reset} />
          </View>
        }
      >
        <Card>
          <View style={styles.titleRow}>
            <Text variant="title3" accessibilityRole="header" style={styles.flex}>
              {summary.title}
            </Text>
            <IconButton
              icon={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
              accessibilityLabel={speaking ? t('lesson.stopListening') : t('lesson.listen')}
              variant="soft"
              onPress={toggleSpeech}
            />
          </View>
          <Markdown source={summary.summary_markdown} />
        </Card>

        {summary.key_points.length > 0 ? (
          <Card>
            <Text variant="bodyStrong" accessibilityRole="header">
              {t('tools.keyPoints')}
            </Text>
            {summary.key_points.map((point) => (
              <View key={point} style={styles.point}>
                <Icon name="checkmark-circle" size={18} tint={colors.success} />
                <Text style={styles.flex}>{point}</Text>
              </View>
            ))}
          </Card>
        ) : null}

        {summary.glossary.length > 0 ? (
          <Card>
            <Text variant="bodyStrong" accessibilityRole="header">
              {t('tools.glossary')}
            </Text>
            {summary.glossary.map((g) => (
              <View key={g.term} style={styles.term}>
                <Text variant="bodyStrong">{g.term}</Text>
                <Text color="textSecondary">{g.definition}</Text>
              </View>
            ))}
          </Card>
        ) : null}

        {sheetId ? <Banner tone="success" message={t('tools.sheetSaved')} /> : null}
        {errorView}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          label={running ? t('tools.working') : t('tools.summarize')}
          size="lg"
          icon="sparkles-outline"
          fullWidth
          loading={running}
          disabled={!hasSource || tool.blocked || running}
          onPress={() => void run()}
          testID="summarize-run"
        />
      }
    >
      <Text color="textSecondary">{t('tools.summarizeSubtitle')}</Text>
      <AiAccessBanners access={tool.access} online={tool.online} configured={tool.configured} isGuest={tool.isGuest} />

      {file ? (
        <Card variant="muted" testID="summary-file">
          <View style={styles.fileRow}>
            {file.previewUri ? (
              <Image source={{ uri: file.previewUri }} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors />
            ) : (
              <Icon name={file.attachment.kind === 'pdf' ? 'document-text-outline' : 'document-outline'} size={28} color="textSecondary" />
            )}
            <View style={styles.flex}>
              <Text variant="caption" color="textSecondary">
                {t(`chat.attachmentKinds.${file.attachment.kind}`)}
              </Text>
              <Text variant="bodyStrong" numberOfLines={2}>
                {file.label}
              </Text>
            </View>
            <IconButton icon="close" accessibilityLabel={t('tools.removeFile')} onPress={() => setFile(null)} disabled={running} />
          </View>
        </Card>
      ) : (
        <>
          <View style={styles.wrap}>
            <Chip icon="document-attach-outline" label={t('tools.pickFile')} onPress={() => void pick('document')} testID="summary-pick-file" />
            <Chip icon="image-outline" label={t('tools.pickImage')} onPress={() => void pick('library')} testID="summary-pick-image" />
            {Platform.OS !== 'web' ? <Chip icon="camera-outline" label={t('chat.takePhoto')} onPress={() => void pick('camera')} testID="summary-camera" /> : null}
          </View>
          <TextField
            label={t('tools.pasteText')}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX_TEXT}
            editable={!running}
            helper={text.length > 0 ? t('tools.characters', { count: text.length, max: MAX_TEXT }) : t('tools.sourceRequired')}
            style={styles.textArea}
            testID="summary-text"
          />
        </>
      )}

      <Text variant="callout">{t('tools.summaryLength')}</Text>
      <SegmentedControl
        accessibilityLabel={t('tools.summaryLength')}
        options={[
          { value: 'short', label: t('tools.lengthShort') },
          { value: 'detailed', label: t('tools.lengthDetailed') },
        ]}
        value={length}
        onChange={(v: Length) => !running && setLength(v)}
      />

      {running ? (
        <Card variant="primarySoft">
          <View style={styles.fileRow} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.primaryText} />
            <Text style={styles.flex}>{t('tools.working')}</Text>
          </View>
        </Card>
      ) : null}
      {errorView}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.sm },
  point: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', marginTop: spacing.sm },
  term: { marginTop: spacing.md, gap: spacing.xs },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 56, height: 56, borderRadius: radii.md },
  textArea: { minHeight: 160, textAlignVertical: 'top' },
});
