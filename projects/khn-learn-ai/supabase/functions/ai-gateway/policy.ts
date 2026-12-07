/**
 * Access policy (pure functions, unit-tested): which assistant serves an
 * action, what parental controls allow, and the rolling 24 h quotas.
 */
import { type AiRequest, type AssistantId, expertForSubject } from '@shared/contracts.ts';

import { GatewayError } from './errors.ts';
import type { AssistantConfig, ControlsInfo, Effort, LearnerInfo, UsageRow } from './types.ts';

export const DEFAULT_EFFORT: Record<AssistantId, Effort> = {
  teacher: 'low',
  math: 'medium',
  language: 'low',
  science: 'low',
  coding: 'medium',
  exam: 'medium',
  creator: 'medium',
  voice: 'low',
};

export function defaultAssistantConfig(id: AssistantId): AssistantConfig {
  return { id, enabled: true, model: 'claude-opus-5-5', effort: DEFAULT_EFFORT[id], dailyLimit: id === 'creator' ? 20 : 100 };
}

export function assistantForAction(req: AiRequest): AssistantId {
  switch (req.action) {
    case 'chat':
      return req.assistantId;
    // Course creation agents: each step runs with the configuration of its assistant.
    case 'course.plan':
    case 'course.save':
      return 'creator';
    case 'course.write':
      return expertForSubject(req.outline.subject_id);
    case 'course.quiz':
      return 'exam';
    case 'course.review':
      return 'teacher';
    case 'exam.generate':
    case 'exam.correct':
      return 'exam';
    case 'translate':
      return 'language';
    case 'sheet.generate':
    case 'flashcards.generate':
    case 'quiz.generate':
    case 'document.summarize':
    case 'answer.correct':
      return 'teacher';
  }
}

/** Actions that do not call a model (and therefore don't consume quota). */
export function usesModel(req: AiRequest): boolean {
  return req.action !== 'course.save';
}

export function hasUploads(req: AiRequest): boolean {
  if (req.action === 'document.summarize') return true;
  return req.action === 'chat' && (req.attachments?.length ?? 0) > 0;
}

export function ageFromBirthYear(birthYear: number, now = new Date()): number {
  return Math.max(0, now.getUTCFullYear() - birthYear);
}

export type QuotaLimits = { ownerDailyRequests: number; ownerDailyTokens: number };

export type UsageSummary = {
  ownerRequests: number;
  ownerTokens: number;
  learnerRequests: number;
  assistantRequests: number;
};

/** Background work done by the gateway itself (counted in tokens, never as a learner request). */
export const INTERNAL_ACTIONS = new Set(['memory.extract']);

/** Failed upstream calls ('error') don't count against the learner. */
export function summarizeUsage(rows: UsageRow[], learnerId: string, assistantId: AssistantId): UsageSummary {
  let ownerRequests = 0;
  let ownerTokens = 0;
  let learnerRequests = 0;
  let assistantRequests = 0;
  for (const r of rows) {
    ownerTokens += r.inputTokens + r.outputTokens;
    if (r.status === 'error' || INTERNAL_ACTIONS.has(r.action)) continue;
    ownerRequests += 1;
    if (r.learnerId === learnerId) {
      learnerRequests += 1;
      if (r.assistantId === assistantId) assistantRequests += 1;
    }
  }
  return { ownerRequests, ownerTokens, learnerRequests, assistantRequests };
}

/**
 * Throws a GatewayError when the request is not allowed. Order matters: the
 * most actionable reason (for the app and the parent) is reported first.
 */
export function checkAccess(input: {
  req: AiRequest;
  learner: LearnerInfo;
  controls: ControlsInfo | null;
  assistant: AssistantConfig;
  usage: UsageRow[];
  limits: QuotaLimits;
}): void {
  const { req, learner, controls, assistant, usage, limits } = input;
  if (learner.deleted) throw new GatewayError('not_found', 'learner_not_found');
  if (!assistant.enabled) throw new GatewayError('assistant_not_allowed', 'assistant_disabled');

  if (learner.kind === 'child') {
    if (!controls || !controls.aiEnabled) throw new GatewayError('ai_disabled', 'ai_disabled_by_parent');
    const isCourse = req.action.startsWith('course.');
    if (isCourse) {
      if (!controls.courseGenerationEnabled) throw new GatewayError('feature_not_allowed', 'course_generation_disabled');
    } else if (!controls.allowedAssistants.includes(assistant.id)) {
      throw new GatewayError('assistant_not_allowed', 'assistant_not_allowed_by_parent', { details: { assistantId: assistant.id } });
    }
    if (hasUploads(req) && !controls.imageUploadEnabled) {
      throw new GatewayError('feature_not_allowed', 'uploads_disabled');
    }
  }

  if (!usesModel(req)) return;
  const summary = summarizeUsage(usage, learner.id, assistant.id);
  if (learner.kind === 'child' && controls && summary.learnerRequests >= controls.dailyAiMessages) {
    throw new GatewayError('rate_limited', 'child_daily_limit', { details: { scope: 'child', limit: controls.dailyAiMessages } });
  }
  if (summary.assistantRequests >= assistant.dailyLimit) {
    throw new GatewayError('rate_limited', 'assistant_daily_limit', { details: { scope: 'assistant', limit: assistant.dailyLimit } });
  }
  if (summary.ownerRequests >= limits.ownerDailyRequests || summary.ownerTokens >= limits.ownerDailyTokens) {
    throw new GatewayError('rate_limited', 'account_daily_limit', { details: { scope: 'account' } });
  }
}

/** Max body size per action: uploads are the only large payloads. */
export function maxBodyBytes(action: string | null): number {
  switch (action) {
    case 'chat':
      return 16_000_000;
    case 'document.summarize':
      return 8_000_000;
    case 'course.quiz':
    case 'course.review':
    case 'course.save':
      return 600_000;
    default:
      return 300_000;
  }
}

/** Output token budget (thinking included) scaled with the effort chosen by the admin. */
export function tokenBudget(base: number, effort: Effort): number {
  const factor = effort === 'high' ? 2 : effort === 'medium' ? 1.5 : 1;
  return Math.round(base * factor);
}
