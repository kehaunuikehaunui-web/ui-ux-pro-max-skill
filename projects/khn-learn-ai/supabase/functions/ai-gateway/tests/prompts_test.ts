import assert from 'node:assert/strict';

import { chatSystemPrompt, supportMessage, type Audience } from '../prompts.ts';

const child: Audience = { age: 10, isMinor: true, level: 'primaire', locale: 'fr' };
const adult: Audience = { age: 35, isMinor: false, level: 'adulte', locale: 'fr' };

Deno.test('voice: practice language different from the UI language keeps the answer in that language', () => {
  const prompt = chatSystemPrompt({ assistantId: 'voice', audience: adult, memory: [], context: { practiceLanguage: 'es' } });
  assert.ok(prompt.includes('Spoken practice'), 'Spoken practice');
  assert.ok(prompt.includes('Answer only in Spanish'), 'Answer only in Spanish');
  // Voice answers are read aloud: no Markdown formatting rules.
  assert.ok(!prompt.includes('Corrections'));
});

Deno.test('voice: practice language equal to the UI language adds nothing', () => {
  const prompt = chatSystemPrompt({ assistantId: 'voice', audience: adult, memory: [], context: { practiceLanguage: 'fr' } });
  assert.ok(!prompt.includes('Spoken practice'));
});

Deno.test('language: practice adds a corrections section in the UI language', () => {
  const prompt = chatSystemPrompt({ assistantId: 'language', audience: child, memory: [], context: { practiceLanguage: 'en' } });
  assert.ok(prompt.includes('Conversation practice'), 'Conversation practice');
  assert.ok(prompt.includes('written in French'), 'written in French');
});

Deno.test('lesson context is escaped and attached', () => {
  const prompt = chatSystemPrompt({ assistantId: 'teacher', audience: child, memory: [], context: { courseTitle: 'Les "fractions"', lessonExcerpt: 'Une fraction…' } });
  assert.ok(prompt.includes('<lesson_context'), '<lesson_context');
  assert.ok(!prompt.includes('title="Les "fractions""'), 'title attribute must be escaped');
});

Deno.test('support message lists the French help lines', () => {
  const fr = supportMessage('fr');
  for (const line of ['3114', '119', '112']) assert.ok(fr.includes(line), line);
});
