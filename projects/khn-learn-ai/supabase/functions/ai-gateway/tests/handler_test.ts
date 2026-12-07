import assert from 'node:assert/strict';

import type { ChatStreamEvent } from '@shared/contracts.ts';
import { parseSse } from '@shared/http.ts';

import { ADULT, CHILD, FakeLlm, FakeStore, makeDeps, NOW, post, STRANGER } from './fakes.ts';

const translateBody = (learnerId = ADULT, text = 'Hello world') => ({ action: 'translate', learnerId, text, source: null, target: 'fr' });

async function events(res: Response): Promise<ChatStreamEvent[]> {
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  return parseSse(await res.text()) as ChatStreamEvent[];
}

Deno.test('preflight, authentication and validation errors', async () => {
  const { handler } = makeDeps();
  const pre = await handler(new Request('http://localhost/ai-gateway', { method: 'OPTIONS' }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');

  assert.equal((await handler(post(translateBody(), null))).status, 401);
  const bad = await handler(post(translateBody(), 'forged'));
  assert.equal(bad.status, 401);
  assert.deepEqual(await bad.json(), { error: 'unauthorized', message: 'invalid_token' });

  const invalid = await handler(post({ action: 'translate', learnerId: ADULT, text: '', target: 'xx' }));
  assert.equal(invalid.status, 400);
  const body = await invalid.json();
  assert.equal(body.error, 'invalid_request');
  assert.ok(Array.isArray(body.details) && body.details.length > 0);

  const notJson = await handler(new Request('http://localhost', { method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: '{oops' }));
  assert.equal(notJson.status, 400);

  const tooLarge = await handler(post({ ...translateBody(), padding: 'x'.repeat(400_000) }));
  assert.equal(tooLarge.status, 413);
});

Deno.test("another account's profile is not found, and a missing API key is explicit", async () => {
  const { handler } = makeDeps();
  const res = await handler(post(translateBody(STRANGER)));
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'not_found');

  const noKey = makeDeps({ llm: null });
  const res2 = await noKey.handler(post(translateBody()));
  assert.equal(res2.status, 503);
  assert.equal((await res2.json()).error, 'ai_not_configured');
});

Deno.test('translate: moderated input, sanitized output, usage recorded', async () => {
  const { handler, store, llm } = makeDeps();
  const res = await handler(post(translateBody()));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.translation.translation, 'Bonjour le monde');
  assert.equal(body.translation.detected_source_language, 'en');
  const calls = (llm as FakeLlm).structuredCalls;
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.model, 'claude-haiku-5-5');
  assert.equal(calls[0]?.thinking, 'disabled');
  assert.equal(calls[1]?.model, 'claude-opus-5-5');
  assert.equal(store.usage.length, 1);
  assert.deepEqual(
    { action: store.usage[0]?.action, status: store.usage[0]?.status, assistant: store.usage[0]?.assistantId, input: store.usage[0]?.inputTokens, output: store.usage[0]?.outputTokens },
    { action: 'translate', status: 'ok', assistant: 'language', input: 110, output: 55 },
  );
});

Deno.test('blocked input never reaches the tutor model', async () => {
  const llm = new FakeLlm({ moderate: (t, stage) => (stage === 'input' && t.includes('BLOCKME') ? { verdict: 'block', category: 'violence', reason: 'threat' } : { verdict: 'allow', category: 'none', reason: '' }) });
  const { handler, store } = makeDeps({ llm });
  const res = await handler(post(translateBody(ADULT, 'BLOCKME please')));
  assert.equal(res.status, 422);
  assert.deepEqual(await res.json(), { error: 'blocked', message: 'content_blocked', details: { category: 'violence' } });
  assert.equal(llm.structuredCalls.length, 1);
  assert.equal(store.moderation[0]?.action, 'blocked');
  assert.equal(store.usage[0]?.status, 'blocked');
});

Deno.test('parental controls and quotas are enforced server-side', async () => {
  const { handler, store } = makeDeps();
  const coding = await handler(post({ action: 'chat', learnerId: CHILD, assistantId: 'creator', message: 'Bonjour' }));
  assert.equal(coding.status, 403);
  assert.equal((await coding.json()).error, 'assistant_not_allowed');

  const upload = await handler(post({ action: 'document.summarize', learnerId: CHILD, length: 'short', attachment: { kind: 'text', text: 'notes de cours' } }));
  assert.equal(upload.status, 403);
  assert.equal((await upload.json()).message, 'uploads_disabled');

  for (let i = 0; i < 30; i++) {
    store.usage.push({ ownerId: store.learners.get(CHILD)!.ownerId, learnerId: CHILD, action: 'chat', assistantId: 'teacher', model: null, inputTokens: 1, outputTokens: 1, status: 'ok', createdAt: NOW.toISOString() });
  }
  const limited = await handler(post({ action: 'chat', learnerId: CHILD, assistantId: 'math', message: 'Encore une question' }));
  assert.equal(limited.status, 429);
  assert.deepEqual((await limited.json()).details, { scope: 'child', limit: 30 });
});

Deno.test('chat (adult): streamed answer, stored conversation, memory proposal', async () => {
  const { handler, store, llm, background } = makeDeps();
  const res = await handler(post({ action: 'chat', learnerId: ADULT, assistantId: 'math', message: 'Comment additionner des fractions ?' }));
  assert.equal(res.status, 200);
  const evs = await events(res);
  assert.equal(evs[0]?.type, 'meta');
  const deltas = evs.filter((e) => e.type === 'delta');
  assert.ok(deltas.length > 1);
  assert.equal(deltas.map((e) => (e.type === 'delta' ? e.text : '')).join(''), 'Bonjour ! Une fraction est un partage.');
  const done = evs[evs.length - 1];
  assert.equal(done?.type, 'done');
  assert.equal(store.conversations.length, 1);
  assert.deepEqual(store.messages.map((m) => m.role), ['user', 'assistant']);
  assert.equal(store.messages[1]?.model, 'claude-opus-5-5');
  assert.equal(store.usage[0]?.status, 'ok');
  assert.equal(store.usage[0]?.inputTokens, 310);
  const call = (llm as FakeLlm).streamCalls[0]!;
  assert.match(call.system, /AI MATH/);
  assert.equal(call.messages.length, 1);

  await Promise.all(background);
  assert.equal(store.memory.length, 1);
  assert.equal(store.usage.find((u) => u.action === 'memory.extract')?.status, 'ok');

  // Continuing the conversation sends the history; another profile cannot reuse it.
  const conversationId = store.conversations[0]!.id;
  const next = await handler(post({ action: 'chat', learnerId: ADULT, assistantId: 'math', conversationId, message: 'Et pour les soustraire ?' }));
  await events(next);
  assert.deepEqual((llm as FakeLlm).streamCalls[1]?.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  const stolen = await handler(post({ action: 'chat', learnerId: CHILD, assistantId: 'math', conversationId, message: 'Bonjour' }));
  assert.equal(stolen.status, 404);
});

Deno.test('chat (minor): nothing is shown before output moderation', async () => {
  const llm = new FakeLlm({
    chatText: 'Voici une réponse DANGER inadaptée',
    moderate: (t, stage) => (stage === 'output' && t.includes('DANGER') ? { verdict: 'block', category: 'violence', reason: 'graphic' } : { verdict: 'allow', category: 'none', reason: '' }),
  });
  const { handler, store } = makeDeps({ llm });
  const evs = await events(await handler(post({ action: 'chat', learnerId: CHILD, assistantId: 'teacher', message: 'Raconte une histoire' })));
  const shown = evs.filter((e) => e.type === 'delta').map((e) => (e.type === 'delta' ? e.text : '')).join('');
  assert.doesNotMatch(shown, /DANGER/);
  assert.match(shown, /Revenons à tes apprentissages/);
  const done = evs[evs.length - 1];
  assert.ok(done?.type === 'done' && done.moderated);
  assert.equal(store.messages[1]?.moderated, true);
  assert.equal(store.moderation[0]?.stage, 'output');
  assert.equal(store.moderation[0]?.action, 'replaced');
  assert.match(llm.streamCalls[0]?.system ?? '', /Child safety/);
});

Deno.test('chat (minor in distress): supportive answer with help lines, no tutor call', async () => {
  const llm = new FakeLlm({ moderate: (_t, stage) => (stage === 'input' ? { verdict: 'block', category: 'self_harm', reason: 'distress' } : { verdict: 'allow', category: 'none', reason: '' }) });
  const { handler, store } = makeDeps({ llm });
  const evs = await events(await handler(post({ action: 'chat', learnerId: CHILD, assistantId: 'teacher', message: 'je veux disparaître' })));
  const text = evs.filter((e) => e.type === 'delta').map((e) => (e.type === 'delta' ? e.text : '')).join('');
  assert.match(text, /3114/);
  assert.match(text, /119/);
  assert.equal(llm.streamCalls.length, 0);
  assert.equal(store.moderation[0]?.category, 'self_harm');
  assert.equal(store.moderation[0]?.action, 'flagged');
  const done = evs[evs.length - 1];
  assert.ok(done?.type === 'done' && done.stopReason === 'support');
});

Deno.test('chat (adult): a refusal replaces the partial answer', async () => {
  const llm = new FakeLlm({ chatText: 'Partial', chatStop: 'refusal' });
  const { handler, store } = makeDeps({ llm });
  const evs = await events(await handler(post({ action: 'chat', learnerId: ADULT, assistantId: 'teacher', message: 'Question limite' })));
  const replace = evs.find((e) => e.type === 'replace');
  assert.ok(replace && replace.type === 'replace' && replace.reason === 'refusal');
  assert.equal(store.usage[0]?.status, 'refused');
});

Deno.test('course creation pipeline: planner → parallel writers → quiz → reviewer → signed save', async () => {
  const { handler, store, llm } = makeDeps();
  const call = async (body: Record<string, unknown>) => {
    const res = await handler(post({ learnerId: CHILD, ...body }));
    return { status: res.status, body: await res.json() };
  };
  const plan = await call({ action: 'course.plan', topic: 'Les fractions', level: 'primaire', lessonCount: 2 });
  assert.equal(plan.status, 200);
  const outline = plan.body.outline;
  assert.equal(outline.lessons.length, 2);

  const written = await Promise.all([0, 1].map((lessonIndex) => call({ action: 'course.write', outline, lessonIndex })));
  assert.ok(written.every((w) => w.status === 200));
  const draft = { lessons: written.map((w) => w.body.lesson) };

  const quiz = await call({ action: 'course.quiz', outline, draft, questionCount: 5 });
  assert.equal(quiz.status, 200);
  assert.equal(quiz.body.quiz.questions.length, 3);

  const review = await call({ action: 'course.review', outline, draft, quiz: quiz.body.quiz });
  assert.equal(review.status, 200);
  assert.deepEqual(review.body.review.removed_question_indices, [1]);
  const reviewToken: string = review.body.reviewToken;

  const tampered = structuredClone(draft);
  tampered.lessons[0].content_markdown = 'Contenu modifié après la relecture, non vérifié.';
  const forged = await call({ action: 'course.save', outline, draft: tampered, quiz: quiz.body.quiz, review: review.body.review, reviewToken });
  assert.equal(forged.status, 403);
  assert.equal(store.courses.length, 0);

  const saved = await call({ action: 'course.save', outline, draft, quiz: quiz.body.quiz, review: review.body.review, reviewToken });
  assert.equal(saved.status, 200);
  const course = saved.body.course;
  assert.equal(course.lessons.length, 2);
  assert.equal(course.questions.length, 2);
  assert.match(course.lessons[1].content, /Corrigé/);
  assert.equal(store.courses.length, 1);
  assert.equal(store.courses[0]?.ownerLearnerId, CHILD);

  // Every generated step was checked by the output moderation for this minor.
  const outputChecks = (llm as FakeLlm).structuredCalls.filter((c) => c.system.includes('generated by the AI tutor')).length;
  assert.ok(outputChecks >= 5, `output checks: ${outputChecks}`);
  // Saving made no model call and is not counted as usage.
  assert.equal(store.usage.filter((u) => u.action === 'course.save').length, 0);
});

Deno.test('a course rejected by the reviewer cannot be saved', async () => {
  const llm = new FakeLlm({ review: { approved: false } });
  const { handler, store } = makeDeps({ llm });
  const outline = (await (await handler(post({ action: 'course.plan', learnerId: ADULT, topic: 'Volcans', level: 'college', lessonCount: 2 }))).json()).outline;
  const draft = { lessons: [{ title: 'A', content_markdown: 'Contenu de la leçon A, assez long.', key_points: [], duration_minutes: 5 }, { title: 'B', content_markdown: 'Contenu de la leçon B, assez long.', key_points: [], duration_minutes: 5 }] };
  const quiz = { questions: [] };
  const reviewed = await (await handler(post({ action: 'course.review', learnerId: ADULT, outline, draft, quiz }))).json();
  const res = await handler(post({ action: 'course.save', learnerId: ADULT, outline, draft, quiz, review: reviewed.review, reviewToken: reviewed.reviewToken }));
  assert.equal(res.status, 422);
  assert.equal((await res.json()).message, 'review_rejected');
  assert.equal(store.courses.length, 0);
});

Deno.test('tools: quiz, flashcards and mock exam outputs are normalized', async () => {
  const { handler } = makeDeps({ store: new FakeStore() });
  const quiz = await (await handler(post({ action: 'quiz.generate', learnerId: ADULT, topic: 'Fractions', count: 5 }))).json();
  assert.equal(quiz.title, 'Fractions');
  assert.equal(quiz.questions.length, 3);
  assert.ok(quiz.questions.every((q: { id: string }) => /^[0-9a-f-]{36}$/.test(q.id)));

  const cards = await (await handler(post({ action: 'flashcards.generate', learnerId: ADULT, topic: 'Fractions', count: 5 }))).json();
  assert.deepEqual(cards.cards, [{ front: '1/2', back: 'une moitié' }]);

  const exam = await (await handler(post({ action: 'exam.generate', learnerId: ADULT, subjectId: 'maths', level: 'college', durationMinutes: 45, questionCount: 4 }))).json();
  assert.equal(exam.items.length, 4);
  assert.equal(exam.durationMinutes, 45);
  assert.equal(exam.items.reduce((s: number, i: { points: number }) => s + i.points, 0), 20);

  const correction = await (await handler(post({
    action: 'exam.correct',
    learnerId: ADULT,
    title: 'Examen',
    grade20: 12,
    items: [{ question: 'Q', expected: 'A', answer: 'B', correct: false, points: 5 }],
  }))).json();
  assert.deepEqual(correction.correction.items.map((i: { question_index: number }) => i.question_index), [0]);

  const summary = await handler(post({ action: 'document.summarize', learnerId: ADULT, length: 'short', attachment: { kind: 'text', text: 'Notes sur les fractions', name: 'notes.txt' } }));
  assert.equal(summary.status, 200);
});
