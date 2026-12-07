import assert from 'node:assert/strict';

import { buildHistory, conversationTitle } from '../chat.ts';
import { chatSystemPrompt } from '../prompts.ts';

Deno.test('history starts with the learner, alternates and ends with the tutor', () => {
  const history = buildHistory(
    [
      { role: 'assistant', content: 'orphan answer', attachments: [] },
      { role: 'user', content: 'Q1', attachments: [{ kind: 'image', mediaType: 'image/png' }] },
      { role: 'user', content: 'Q1 bis', attachments: [] },
      { role: 'assistant', content: 'A1', attachments: [] },
      { role: 'user', content: 'Q2 (no answer saved)', attachments: [] },
    ],
    'fr',
  );
  assert.deepEqual(history.map((t) => t.role), ['user', 'assistant', 'user', 'assistant']);
  assert.match(String(history[0]?.content), /Pièce\(s\) jointe\(s\).*image/);
  assert.match(String(history[0]?.content), /Q1 bis/);
  assert.equal(history[3]?.content, '(pas de réponse)');
});

Deno.test('history keeps the most recent turns within the budget', () => {
  const long = 'x'.repeat(30);
  const messages = Array.from({ length: 10 }, (_, i) => ({ role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant', content: `${i}${long}`, attachments: [] }));
  const history = buildHistory(messages, 'en', 100);
  assert.equal(history[0]?.role, 'user');
  assert.ok(history.reduce((s, t) => s + String(t.content).length, 0) <= 100);
  assert.match(String(history[history.length - 1]?.content), /^9/);
});

Deno.test('conversation titles are single-line and bounded', () => {
  assert.equal(conversationTitle('  Bonjour\n\ntoi  '), 'Bonjour toi');
  assert.equal(conversationTitle('a'.repeat(200)).length, 80);
});

Deno.test('system prompts adapt to minors, voice and language practice', () => {
  const minor = chatSystemPrompt({ assistantId: 'voice', audience: { age: 9, isMinor: true, level: 'primaire', locale: 'fr' }, memory: [] });
  assert.match(minor, /AI VOICE/);
  assert.match(minor, /3114/);
  assert.match(minor, /Answer in French|answer in French/);
  assert.doesNotMatch(minor, /Formatting: the app renders/);
  const adult = chatSystemPrompt({
    assistantId: 'language',
    audience: { age: 30, isMinor: false, level: 'adulte', locale: 'fr' },
    memory: [{ id: 'm', kind: 'goal', content: 'Préparer le TOEIC' }],
    context: { practiceLanguage: 'en', courseTitle: 'Anglais "pro"', lessonExcerpt: 'Present perfect' },
  });
  assert.match(adult, /Conversation practice: talk with the learner in English/);
  assert.match(adult, /<learner_memory>\n- \[goal\] Préparer le TOEIC/);
  assert.match(adult, /<lesson_context title="Anglais  pro ">/);
  assert.doesNotMatch(adult, /Child safety/);
});
