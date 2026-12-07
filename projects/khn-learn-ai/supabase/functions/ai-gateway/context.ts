/**
 * Request context (who is asking, for which profile, under which rules),
 * usage metering and the moderation steps shared by every action.
 */
import type { AiRequest } from '@shared/contracts.ts';

import { GatewayError } from './errors.ts';
import { type Llm, type LlmUsage, RefusalError } from './llm.ts';
import { auditExcerpt, moderate, type ModerationInput } from './moderation.ts';
import { ageFromBirthYear, assistantForAction, defaultAssistantConfig, usesModel } from './policy.ts';
import type { Audience } from './prompts.ts';
import type { AuthUser, Background, RequestContext, Store, UsageRow } from './types.ts';

export type GatewayDeps = {
  store: Store;
  llm: Llm | null;
  config: { signingSecret: string; ownerDailyRequests: number; ownerDailyTokens: number; utilityModel: string };
  background: Background;
  now: () => Date;
};
export type ReadyDeps = GatewayDeps & { llm: Llm };

export const DAY_MS = 24 * 60 * 60 * 1000;

export async function buildContext(
  deps: GatewayDeps,
  user: AuthUser,
  req: AiRequest,
  requestId: string,
): Promise<{ ctx: RequestContext; usage: UsageRow[] }> {
  const [profile, learner] = await Promise.all([deps.store.getProfile(user.id), deps.store.getLearner(req.learnerId)]);
  if (!profile) throw new GatewayError('unauthorized', 'profile_missing');
  // Same answer for "does not exist" and "not yours": no information leak.
  if (!learner || learner.ownerId !== user.id) throw new GatewayError('not_found', 'learner_not_found');

  const assistantId = assistantForAction(req);
  const since = new Date(deps.now().getTime() - DAY_MS).toISOString();
  const [controls, assistantRow, usage, memory] = await Promise.all([
    learner.kind === 'child' ? deps.store.getControls(learner.id) : Promise.resolve(null),
    deps.store.getAssistantConfig(assistantId),
    usesModel(req) ? deps.store.listUsageSince(user.id, since) : Promise.resolve([]),
    req.action === 'chat' && learner.memoryEnabled ? deps.store.listMemory(learner.id, 20) : Promise.resolve([]),
  ]);
  const age = ageFromBirthYear(learner.birthYear, deps.now());
  return {
    ctx: {
      requestId,
      user,
      profile,
      learner,
      age,
      isMinor: age < 18,
      controls,
      locale: req.locale ?? profile.locale,
      assistant: assistantRow ?? defaultAssistantConfig(assistantId),
      memory,
    },
    usage,
  };
}

export function audienceOf(ctx: RequestContext): Audience {
  return { age: ctx.age, isMinor: ctx.isMinor, level: ctx.learner.level, locale: ctx.locale };
}

/** Sums tokens of every model call made for one request (main call + moderation). */
export class UsageMeter {
  inputTokens = 0;
  outputTokens = 0;
  model: string | null = null;

  add(usage: LlmUsage | null | undefined, model?: string): void {
    if (!usage) return;
    this.inputTokens += usage.inputTokens;
    this.outputTokens += usage.outputTokens;
    if (model) this.model = model;
  }

  /** Errors may carry the usage of a call that produced an unusable output. */
  addFromError(error: unknown): void {
    if (error instanceof RefusalError) this.add(error.usage);
    else if (error instanceof GatewayError) {
      const details = error.details as { usage?: LlmUsage } | undefined;
      this.add(details?.usage);
    }
  }
}

export function usageStatusFor(error: unknown): UsageRow['status'] {
  if (error instanceof RefusalError) return 'refused';
  if (error instanceof GatewayError && error.code === 'blocked') return 'blocked';
  return 'error';
}

/** Usage logs must never break a response: failures are only reported in the function logs. */
export async function logUsage(
  deps: GatewayDeps,
  ctx: RequestContext,
  action: string,
  meter: UsageMeter,
  status: UsageRow['status'],
): Promise<void> {
  try {
    await deps.store.logUsage({
      ownerId: ctx.user.id,
      learnerId: ctx.learner.id,
      action,
      assistantId: ctx.assistant.id,
      model: meter.model ?? ctx.assistant.model,
      inputTokens: meter.inputTokens,
      outputTokens: meter.outputTokens,
      status,
    });
  } catch (error) {
    console.error(`[ai-gateway] ${ctx.requestId} usage log failed`, error instanceof Error ? error.message : error);
  }
}

async function logModerationSafe(deps: GatewayDeps, ctx: RequestContext, row: Parameters<Store['logModeration']>[0]) {
  try {
    await deps.store.logModeration(row);
  } catch (error) {
    console.error(`[ai-gateway] ${ctx.requestId} moderation log failed`, error instanceof Error ? error.message : error);
  }
}

export type InputVerdict = 'ok' | 'distress' | 'support';

/**
 * Checks what the learner sent. Blocked content throws `blocked`; self-harm
 * signals never block silently: minors get a supportive fixed answer
 * ('support'), adults an empathetic answer ('distress').
 * Fails closed for minors when the classifier is unavailable.
 */
export async function moderateInput(
  deps: ReadyDeps,
  ctx: RequestContext,
  meter: UsageMeter,
  input: Omit<ModerationInput, 'stage' | 'isMinor' | 'age'>,
  signal?: AbortSignal,
): Promise<InputVerdict> {
  if (!input.text.trim() && !(input.images?.length) && !(input.documents?.length)) return 'ok';
  let result;
  try {
    result = await moderate(deps.llm, deps.config.utilityModel, { ...input, stage: 'input', isMinor: ctx.isMinor, age: ctx.age }, signal);
  } catch (error) {
    meter.addFromError(error);
    if (ctx.isMinor) throw new GatewayError('upstream_error', 'moderation_unavailable');
    console.warn(`[ai-gateway] ${ctx.requestId} input moderation unavailable (adult, continuing)`);
    return 'ok';
  }
  meter.add(result.usage);
  if (result.category === 'self_harm') {
    await logModerationSafe(deps, ctx, {
      ownerId: ctx.user.id,
      learnerId: ctx.learner.id,
      stage: 'input',
      category: 'self_harm',
      action: 'flagged',
      excerpt: null,
    });
    return ctx.isMinor ? 'support' : 'distress';
  }
  if (result.verdict === 'block') {
    await logModerationSafe(deps, ctx, {
      ownerId: ctx.user.id,
      learnerId: ctx.learner.id,
      stage: 'input',
      category: result.category,
      action: 'blocked',
      excerpt: auditExcerpt(input.text),
    });
    throw new GatewayError('blocked', 'content_blocked', { details: { category: result.category } });
  }
  return 'ok';
}

/** For minors only: returns the category when generated content must not be shown. */
export async function moderateOutput(
  deps: ReadyDeps,
  ctx: RequestContext,
  meter: UsageMeter,
  text: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!ctx.isMinor || !text.trim()) return null;
  let result;
  try {
    result = await moderate(deps.llm, deps.config.utilityModel, { stage: 'output', isMinor: true, age: ctx.age, text }, signal);
  } catch (error) {
    meter.addFromError(error);
    throw new GatewayError('upstream_error', 'moderation_unavailable');
  }
  meter.add(result.usage);
  if (result.verdict !== 'block') return null;
  await logModerationSafe(deps, ctx, {
    ownerId: ctx.user.id,
    learnerId: ctx.learner.id,
    stage: 'output',
    category: result.category,
    action: 'replaced',
    excerpt: auditExcerpt(text),
  });
  return result.category;
}
