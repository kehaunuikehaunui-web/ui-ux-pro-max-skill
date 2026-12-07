/**
 * Model access behind a small interface so handlers can be tested with a fake.
 * The Anthropic implementation streams every call (long generations never hit
 * HTTP idle timeouts) and validates structured outputs with the shared Zod schemas.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';

import { GatewayError } from './errors.ts';
import type { Effort } from './types.ts';

export type ContentPart = Anthropic.ContentBlockParam;
export type ChatTurn = { role: 'user' | 'assistant'; content: string | ContentPart[] };
export type LlmUsage = { inputTokens: number; outputTokens: number };

export type StructuredCall<T> = {
  model: string;
  effort: Effort;
  system: string;
  content: string | ContentPart[];
  schema: z.ZodType<T>;
  maxTokens: number;
  /** Utility calls (moderation, memory) run without thinking where the model allows it. */
  thinking?: 'disabled';
  userId?: string;
  signal?: AbortSignal;
};

/**
 * Whether a model accepts `thinking: {type: 'disabled'}` (Haiku 5.x, at the low
 * effort used for utility calls). Opus 5.5 and Sonnet 5.5 reject it with a 400:
 * for them the parameter is omitted and the model thinks adaptively.
 */
export function supportsDisabledThinking(model: string): boolean {
  return /^claude-haiku-5(?:-|$)/.test(model);
}

export type StructuredResult<T> = { data: T; usage: LlmUsage; model: string };

export type StreamCall = {
  model: string;
  effort: Effort;
  system: string;
  messages: ChatTurn[];
  maxTokens: number;
  onText: (delta: string) => void;
  userId?: string;
  signal?: AbortSignal;
};

export type StreamResult = { text: string; stopReason: string | null; usage: LlmUsage; model: string };

export interface Llm {
  structured<T>(call: StructuredCall<T>): Promise<StructuredResult<T>>;
  stream(call: StreamCall): Promise<StreamResult>;
}

/** Thrown when a structured call was refused, so callers can log it as 'refused'. */
export class RefusalError extends GatewayError {
  readonly usage: LlmUsage;
  constructor(usage: LlmUsage) {
    super('refused', 'model_refused');
    this.usage = usage;
  }
}

function usageOf(message: Anthropic.Message): LlmUsage {
  const u = message.usage;
  return {
    inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens ?? 0,
  };
}

function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

/** Maps SDK errors to client-safe gateway errors (details stay in the server logs). */
export function mapUpstreamError(error: unknown): GatewayError {
  if (error instanceof GatewayError) return error;
  if (error instanceof Anthropic.APIUserAbortError) return new GatewayError('upstream_error', 'aborted', { status: 499 });
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    console.error('[llm] credentials rejected by the model provider');
    return new GatewayError('ai_not_configured', 'provider_credentials_rejected');
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return new GatewayError('ai_busy', 'provider_busy');
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new GatewayError('upstream_error', 'provider_unreachable', { status: 504 });
  }
  if (error instanceof Anthropic.APIError) {
    console.error('[llm] provider error', error.status, error.message);
    return new GatewayError('upstream_error', 'provider_error');
  }
  console.error('[llm] unexpected error', error instanceof Error ? error.message : error);
  return new GatewayError('upstream_error', 'provider_error');
}

export function createAnthropicLlm(apiKey: string): Llm {
  const client = new Anthropic({ apiKey, timeout: 140_000, maxRetries: 1 });

  return {
    async structured<T>(call: StructuredCall<T>): Promise<StructuredResult<T>> {
      const format = zodOutputFormat(call.schema);
      let message: Anthropic.Message;
      try {
        const stream = client.messages.stream(
          {
            model: call.model,
            max_tokens: call.maxTokens,
            system: call.system,
            messages: [{ role: 'user', content: call.content }],
            ...(call.thinking === 'disabled' && supportsDisabledThinking(call.model) ? { thinking: { type: 'disabled' as const } } : {}),
            // Plain JSON format (no `parse`): the SDK must not throw before we inspect stop_reason.
            output_config: { effort: call.effort, format: { type: 'json_schema', schema: format.schema } },
            ...(call.userId ? { metadata: { user_id: call.userId } } : {}),
          },
          { signal: call.signal },
        );
        message = await stream.finalMessage();
      } catch (error) {
        throw mapUpstreamError(error);
      }
      const usage = usageOf(message);
      if (message.stop_reason === 'refusal') throw new RefusalError(usage);
      if (message.stop_reason === 'max_tokens') {
        throw new GatewayError('invalid_output', 'output_truncated', { details: { usage } });
      }
      try {
        return { data: format.parse(textOf(message)) as T, usage, model: message.model };
      } catch (error) {
        console.error('[llm] structured output rejected', error instanceof Error ? error.message.slice(0, 500) : error);
        throw new GatewayError('invalid_output', 'output_invalid', { details: { usage } });
      }
    },

    async stream(call: StreamCall): Promise<StreamResult> {
      try {
        const stream = client.messages.stream(
          {
            model: call.model,
            max_tokens: call.maxTokens,
            system: call.system,
            messages: call.messages,
            output_config: { effort: call.effort },
            // Caches the system prompt + history prefix across the turns of a conversation.
            cache_control: { type: 'ephemeral' },
            ...(call.userId ? { metadata: { user_id: call.userId } } : {}),
          },
          { signal: call.signal },
        );
        stream.on('text', (delta) => call.onText(delta));
        const message = await stream.finalMessage();
        return { text: textOf(message), stopReason: message.stop_reason ?? null, usage: usageOf(message), model: message.model };
      } catch (error) {
        throw mapUpstreamError(error);
      }
    },
  };
}
