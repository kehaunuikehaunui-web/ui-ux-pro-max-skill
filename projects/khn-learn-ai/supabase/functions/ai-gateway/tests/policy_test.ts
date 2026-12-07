import assert from 'node:assert/strict';

import type { AiRequest } from '@shared/contracts.ts';

import { GatewayError } from '../errors.ts';
import { assistantForAction, checkAccess, defaultAssistantConfig, maxBodyBytes, summarizeUsage, tokenBudget } from '../policy.ts';
import type { ControlsInfo, LearnerInfo, UsageRow } from '../types.ts';
import { CHILD } from './fakes.ts';

const child: LearnerInfo = { id: CHILD, ownerId: 'o', kind: 'child', birthYear: 2016, level: 'primaire', memoryEnabled: true, deleted: false };
const adult: LearnerInfo = { ...child, id: 'adult', kind: 'self', birthYear: 1990, level: 'adulte' };
const controls: ControlsInfo = { aiEnabled: true, allowedAssistants: ['teacher', 'math'], dailyAiMessages: 3, courseGenerationEnabled: false, imageUploadEnabled: false };
const limits = { ownerDailyRequests: 10, ownerDailyTokens: 10_000 };
const chat = (assistantId: 'teacher' | 'coding' = 'teacher', attachments = 0): AiRequest => ({
  action: 'chat',
  learnerId: CHILD,
  assistantId,
  message: 'Bonjour',
  attachments: Array.from({ length: attachments }, () => ({ kind: 'text' as const, text: 'notes' })),
});
const row = (over: Partial<UsageRow> = {}): UsageRow => ({ action: 'chat', learnerId: CHILD, assistantId: 'teacher', status: 'ok', inputTokens: 10, outputTokens: 10, ...over });

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    assert.ok(error instanceof GatewayError);
    return `${error.code}:${error.message}`;
  }
}

Deno.test('assistantForAction routes agents and tools to their assistant', () => {
  assert.equal(assistantForAction(chat('coding')), 'coding');
  assert.equal(assistantForAction({ action: 'course.plan', learnerId: CHILD, topic: 'x y', level: 'college', lessonCount: 3 }), 'creator');
  assert.equal(assistantForAction({ action: 'translate', learnerId: CHILD, text: 'hi', source: null, target: 'fr' }), 'language');
  const outline = { title: 't', summary: 's', subject_id: 'maths' as const, level: 'college' as const, age_min: 11, age_max: 14, tags: [], lessons: [] };
  assert.equal(assistantForAction({ action: 'course.write', learnerId: CHILD, outline, lessonIndex: 0 }), 'math');
  assert.equal(assistantForAction({ action: 'course.write', learnerId: CHILD, outline: { ...outline, subject_id: 'histoire-geo' }, lessonIndex: 0 }), 'teacher');
  const draft = { lessons: [] };
  assert.equal(assistantForAction({ action: 'course.quiz', learnerId: CHILD, outline, draft, questionCount: 5 }), 'exam');
  assert.equal(assistantForAction({ action: 'course.review', learnerId: CHILD, outline, draft, quiz: { questions: [] } }), 'teacher');
  assert.equal(assistantForAction({ action: 'exam.generate', learnerId: CHILD, subjectId: 'maths', level: 'lycee', durationMinutes: 60, questionCount: 8 }), 'exam');
  assert.equal(assistantForAction({ action: 'quiz.generate', learnerId: CHILD, topic: 'atomes', count: 5 }), 'teacher');
});

Deno.test('parental controls: AI switch, allowed assistants, features', () => {
  const teacher = defaultAssistantConfig('teacher');
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: child, controls: { ...controls, aiEnabled: false }, assistant: teacher, usage: [], limits })), 'ai_disabled:ai_disabled_by_parent');
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: child, controls: null, assistant: teacher, usage: [], limits })), 'ai_disabled:ai_disabled_by_parent');
  assert.equal(
    codeOf(() => checkAccess({ req: chat('coding'), learner: child, controls, assistant: defaultAssistantConfig('coding'), usage: [], limits })),
    'assistant_not_allowed:assistant_not_allowed_by_parent',
  );
  assert.equal(codeOf(() => checkAccess({ req: chat('teacher', 1), learner: child, controls, assistant: teacher, usage: [], limits })), 'feature_not_allowed:uploads_disabled');
  const plan: AiRequest = { action: 'course.plan', learnerId: CHILD, topic: 'volcans', level: 'primaire', lessonCount: 2 };
  assert.equal(codeOf(() => checkAccess({ req: plan, learner: child, controls, assistant: defaultAssistantConfig('creator'), usage: [], limits })), 'feature_not_allowed:course_generation_disabled');
  // Course generation is governed by its own switch, not by the assistant list.
  assert.equal(codeOf(() => checkAccess({ req: plan, learner: child, controls: { ...controls, courseGenerationEnabled: true }, assistant: defaultAssistantConfig('creator'), usage: [], limits })), null);
  // Adults are not subject to parental controls.
  assert.equal(codeOf(() => checkAccess({ req: chat('coding', 1), learner: adult, controls: null, assistant: defaultAssistantConfig('coding'), usage: [], limits })), null);
});

Deno.test('admin switch and deleted profiles', () => {
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: adult, controls: null, assistant: { ...defaultAssistantConfig('teacher'), enabled: false }, usage: [], limits })), 'assistant_not_allowed:assistant_disabled');
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: { ...adult, deleted: true }, controls: null, assistant: defaultAssistantConfig('teacher'), usage: [], limits })), 'not_found:learner_not_found');
});

Deno.test('rolling quotas: child, assistant and account', () => {
  const teacher = defaultAssistantConfig('teacher');
  const three = [row(), row(), row({ assistantId: 'math' })];
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: child, controls, assistant: teacher, usage: three, limits })), 'rate_limited:child_daily_limit');
  // Failed calls and internal background work don't count against the learner.
  const notCounted = [row(), row({ status: 'error' }), row({ action: 'memory.extract', assistantId: null })];
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: child, controls, assistant: teacher, usage: notCounted, limits })), null);
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: adult, controls: null, assistant: { ...teacher, dailyLimit: 1 }, usage: [row({ learnerId: 'adult' })], limits })), 'rate_limited:assistant_daily_limit');
  const busy = Array.from({ length: 10 }, () => row({ learnerId: 'someone-else' }));
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: adult, controls: null, assistant: teacher, usage: busy, limits })), 'rate_limited:account_daily_limit');
  const tokens = [row({ learnerId: 'x', inputTokens: 9_000, outputTokens: 1_000 })];
  assert.equal(codeOf(() => checkAccess({ req: chat(), learner: adult, controls: null, assistant: teacher, usage: tokens, limits })), 'rate_limited:account_daily_limit');
  // Saving a reviewed course makes no model call: never blocked by quotas.
  const save = { action: 'course.save', learnerId: CHILD } as unknown as AiRequest;
  assert.equal(codeOf(() => checkAccess({ req: save, learner: child, controls: { ...controls, courseGenerationEnabled: true }, assistant: defaultAssistantConfig('creator'), usage: three, limits })), null);
});

Deno.test('usage summary, budgets and body limits', () => {
  const s = summarizeUsage([row(), row({ assistantId: 'math' }), row({ learnerId: 'other' }), row({ status: 'error', inputTokens: 5, outputTokens: 0 })], CHILD, 'teacher');
  assert.deepEqual(s, { ownerRequests: 3, ownerTokens: 65, learnerRequests: 2, assistantRequests: 1 });
  assert.equal(tokenBudget(8000, 'low'), 8000);
  assert.equal(tokenBudget(8000, 'medium'), 12000);
  assert.equal(tokenBudget(8000, 'high'), 16000);
  assert.ok(maxBodyBytes('chat') > maxBodyBytes('document.summarize'));
  assert.ok(maxBodyBytes('translate') < 1_000_000);
});
