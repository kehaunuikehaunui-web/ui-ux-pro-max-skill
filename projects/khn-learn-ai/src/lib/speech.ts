/**
 * Text-to-speech (expo-speech, works in Expo Go and on web) and speech
 * recognition (expo-speech-recognition: native module present only in a
 * development/production build; Web Speech API in compatible browsers).
 */
import * as Speech from 'expo-speech';

import type { LanguageCode } from '@shared/contracts';

import { markdownToPlainText } from './markdown';

export const SPEECH_LOCALES: Record<LanguageCode, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-PT',
  ar: 'ar-SA',
  zh: 'zh-CN',
};

/** Android refuses utterances above ~4000 characters: long answers are queued in chunks. */
const MAX_UTTERANCE = 3500;

export function splitForSpeech(text: string, max = MAX_UTTERANCE): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const sentence of text.split(/(?<=[.!?…:;\n])\s+/)) {
    if (!sentence) continue;
    if ((current + ' ' + sentence).trim().length <= max) {
      current = (current + ' ' + sentence).trim();
      continue;
    }
    if (current) chunks.push(current);
    // A single sentence longer than the limit is cut on spaces.
    let rest = sentence;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(' ', max) > 0 ? rest.lastIndexOf(' ', max) : max;
      chunks.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    current = rest;
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Reads a Markdown answer aloud (stops what was playing). */
export function speak(markdown: string, language: LanguageCode, callbacks: { onDone?: () => void } = {}): void {
  void Speech.stop();
  const chunks = splitForSpeech(markdownToPlainText(markdown));
  chunks.forEach((chunk, i) => {
    Speech.speak(chunk, {
      language: SPEECH_LOCALES[language],
      onDone: i === chunks.length - 1 ? callbacks.onDone : undefined,
      // A stop or an error can happen on any chunk: queued chunks are then dropped.
      onStopped: callbacks.onDone,
      onError: callbacks.onDone,
    });
  });
  if (chunks.length === 0) callbacks.onDone?.();
}

export function stopSpeaking(): void {
  void Speech.stop();
}

// ---------------------------------------------------------------------------
// Speech recognition
// ---------------------------------------------------------------------------

type RecognitionModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
let recognition: RecognitionModule | null | undefined;

/** The recognition module, or null when the native module is missing (Expo Go). */
export function speechRecognition(): RecognitionModule | null {
  if (recognition !== undefined) return recognition;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    recognition = (require('expo-speech-recognition') as typeof import('expo-speech-recognition')).ExpoSpeechRecognitionModule;
  } catch {
    recognition = null;
  }
  return recognition;
}

export function isSpeechRecognitionAvailable(): boolean {
  const mod = speechRecognition();
  if (!mod) return false;
  try {
    return mod.isRecognitionAvailable();
  } catch {
    return false;
  }
}
