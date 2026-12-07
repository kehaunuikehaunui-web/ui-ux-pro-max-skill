/**
 * `chat` action: conversation with one of the 8 assistants, streamed to the
 * app as server-sent events. Adults receive text as it is generated; for
 * minors the full answer is generated, moderated, then sent.
 */
import type { ChatRequest, ChatStreamEvent } from '@shared/contracts.ts';
import { sseResponse } from '@shared/http.ts';

import { attachmentModeration, attachmentParts } from './actions.ts';
import { audienceOf, type InputVerdict, logUsage, moderateInput, moderateOutput, type ReadyDeps, UsageMeter, usageStatusFor } from './context.ts';
import { GatewayError, toErrorBody } from './errors.ts';
import type { ChatTurn, ContentPart } from './llm.ts';
import { extractMemory, MAX_MEMORY_ITEMS } from './memory.ts';
import { tokenBudget } from './policy.ts';
import { chatSystemPrompt, moderatedReplacement, refusalReplacement, supportMessage } from './prompts.ts';
import type { AttachmentMeta, ConversationInfo, HistoryMessage, RequestContext } from './types.ts';

const HISTORY_MESSAGES = 20;
const HISTORY_MAX_CHARS = 48_000;

export function conversationTitle(message: string): string {
  const flat = message.replace(/\s+/g, ' ').trim();
  return flat.length > 80 ? `${flat.slice(0, 79).trimEnd()}…` : flat;
}

function attachmentNote(meta: AttachmentMeta[], locale: 'fr' | 'en'): string {
  if (meta.length === 0) return '';
  const names = meta.map((m) => m.name ?? (m.kind === 'image' ? 'image' : m.kind === 'pdf' ? 'PDF' : 'texte')).join(', ');
  return locale === 'fr' ? `[Pièce(s) jointe(s) envoyée(s) précédemment : ${names}]\n` : `[Previously attached: ${names}]\n`;
}

/**
 * Turns stored messages into a valid alternating history: starts with a user
 * turn, merges consecutive turns of the same role and keeps the most recent
 * messages within a character budget.
 */
export function buildHistory(messages: HistoryMessage[], locale: 'fr' | 'en', maxChars = HISTORY_MAX_CHARS): ChatTurn[] {
  const turns: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of messages) {
    const text = `${m.role === 'user' ? attachmentNote(m.attachments, locale) : ''}${m.content}`.trim();
    if (!text) continue;
    const last = turns[turns.length - 1];
    if (last && last.role === m.role) last.content = `${last.content}\n\n${text}`;
    else turns.push({ role: m.role, content: text });
  }
  let total = turns.reduce((sum, t) => sum + t.content.length, 0);
  while (turns.length > 0 && (total > maxChars || turns[0]?.role !== 'user')) {
    total -= turns.shift()?.content.length ?? 0;
  }
  // The new user message is appended next: the history must end with the assistant.
  if (turns.length > 0 && turns[turns.length - 1]?.role === 'user') {
    turns.push({ role: 'assistant', content: locale === 'fr' ? '(pas de réponse)' : '(no answer)' });
  }
  return turns;
}

function attachmentsMeta(req: ChatRequest): AttachmentMeta[] {
  return (req.attachments ?? []).map((a) =>
    a.kind === 'image' ? { kind: 'image', mediaType: a.mediaType } : { kind: a.kind, ...(a.name ? { name: a.name.slice(0, 120) } : {}) },
  );
}

/** Sends a finished text in small chunks so the app renders it progressively. */
function sendInChunks(send: (e: ChatStreamEvent) => boolean, text: string, size = 400) {
  for (let i = 0; i < text.length; i += size) {
    if (!send({ type: 'delta', text: text.slice(i, i + size) })) return;
  }
}

export async function handleChat(req: ChatRequest, ctx: RequestContext, deps: ReadyDeps, requestSignal: AbortSignal): Promise<Response> {
  const meter = new UsageMeter();

  // 1. Checks that must answer with a plain JSON error (before the stream starts).
  let existing: ConversationInfo | null = null;
  if (req.conversationId) {
    existing = await deps.store.getConversation(req.conversationId);
    if (!existing || existing.learnerId !== ctx.learner.id || existing.assistantId !== req.assistantId) {
      throw new GatewayError('not_found', 'conversation_not_found');
    }
  }
  let verdict: InputVerdict;
  try {
    const uploads = attachmentModeration(req.attachments ?? [], ctx.isMinor);
    verdict = await moderateInput(deps, ctx, meter, { ...uploads, text: `${req.message}\n${uploads.text}` }, requestSignal);
  } catch (error) {
    meter.addFromError(error);
    await logUsage(deps, ctx, 'chat', meter, usageStatusFor(error));
    throw error;
  }

  // 2. Streaming part.
  return sseResponse(async (writer, clientGone) => {
    const send = (event: ChatStreamEvent) => writer.send(event);
    const abort = new AbortController();
    const onAbort = () => abort.abort();
    clientGone.addEventListener('abort', onAbort);
    requestSignal.addEventListener('abort', onAbort);
    try {
      const conversation =
        existing ??
        (await deps.store.createConversation({ learnerId: ctx.learner.id, assistantId: req.assistantId, title: conversationTitle(req.message) }));
      const history = existing ? await deps.store.listMessages(conversation.id, HISTORY_MESSAGES) : [];
      await deps.store.insertMessage({
        conversationId: conversation.id,
        role: 'user',
        content: req.message,
        attachments: attachmentsMeta(req),
        moderated: verdict !== 'ok',
        model: null,
      });
      send({ type: 'meta', conversationId: conversation.id, assistantId: req.assistantId, model: ctx.assistant.model });

      // Minor expressing distress: fixed supportive answer with help lines, no model call.
      if (verdict === 'support') {
        const text = supportMessage(ctx.locale);
        sendInChunks(send, text);
        const messageId = await deps.store.insertMessage({
          conversationId: conversation.id,
          role: 'assistant',
          content: text,
          attachments: [],
          moderated: true,
          model: null,
        });
        await deps.store.touchConversation(conversation.id);
        await logUsage(deps, ctx, 'chat', meter, 'blocked');
        send({ type: 'done', messageId, stopReason: 'support', moderated: true });
        return;
      }

      const content: ContentPart[] = [...attachmentParts(req.attachments ?? []), { type: 'text', text: req.message }];
      const messages: ChatTurn[] = [...buildHistory(history, ctx.locale), { role: 'user', content }];
      const system = chatSystemPrompt({
        assistantId: req.assistantId,
        audience: audienceOf(ctx),
        memory: ctx.memory,
        context: req.context,
        distress: verdict === 'distress',
      });
      const streamToClient = !ctx.isMinor;
      const result = await deps.llm.stream({
        model: ctx.assistant.model,
        effort: ctx.assistant.effort,
        system,
        messages,
        maxTokens: tokenBudget(req.assistantId === 'voice' ? 3_000 : 8_000, ctx.assistant.effort),
        onText: (delta) => {
          if (streamToClient) send({ type: 'delta', text: delta });
        },
        userId: ctx.user.id,
        signal: abort.signal,
      });
      meter.add(result.usage, result.model);

      let text = result.text.trim();
      let moderated = false;
      let status: 'ok' | 'refused' = 'ok';
      if (result.stopReason === 'refusal') {
        status = 'refused';
        text = refusalReplacement(ctx.locale);
        if (streamToClient) send({ type: 'replace', text, reason: 'refusal' });
        else sendInChunks(send, text);
      } else {
        if (!text) {
          text = ctx.locale === 'fr' ? "Je n'ai pas réussi à formuler une réponse. Peux-tu reformuler ta question ?" : "I couldn't produce an answer. Could you rephrase your question?";
          if (streamToClient) send({ type: 'replace', text, reason: 'empty' });
        }
        if (!streamToClient) {
          const category = await moderateOutput(deps, ctx, meter, text, abort.signal);
          if (category) {
            moderated = true;
            text = moderatedReplacement(ctx.locale);
          }
          sendInChunks(send, text);
        }
      }

      const messageId = await deps.store.insertMessage({
        conversationId: conversation.id,
        role: 'assistant',
        content: text.slice(0, 60_000),
        attachments: [],
        moderated,
        model: result.model,
      });
      await deps.store.touchConversation(conversation.id);
      await logUsage(deps, ctx, 'chat', meter, status);
      send({ type: 'done', messageId, stopReason: result.stopReason, moderated });

      if (ctx.learner.memoryEnabled && status === 'ok' && !moderated && req.message.length >= 20) {
        deps.background(rememberFromExchange(deps, ctx, req.message, text));
      }
    } catch (error) {
      meter.addFromError(error);
      await logUsage(deps, ctx, 'chat', meter, usageStatusFor(error));
      if (abort.signal.aborted) return; // client left: nothing to send
      const { body } = toErrorBody(error);
      if (!(error instanceof GatewayError)) console.error(`[ai-gateway] ${ctx.requestId} chat failed`, error instanceof Error ? error.message : error);
      send({ type: 'error', error: body.error, message: body.message });
    } finally {
      clientGone.removeEventListener('abort', onAbort);
      requestSignal.removeEventListener('abort', onAbort);
    }
  }, { headers: { 'x-request-id': ctx.requestId } });
}

async function rememberFromExchange(deps: ReadyDeps, ctx: RequestContext, userMessage: string, reply: string): Promise<void> {
  try {
    if ((await deps.store.countMemory(ctx.learner.id)) >= MAX_MEMORY_ITEMS) return;
    const { items, usage, model } = await extractMemory(deps.llm, deps.config.utilityModel, {
      locale: ctx.locale,
      existing: ctx.memory,
      userMessage,
      assistantReply: reply,
    });
    await deps.store.insertMemory(ctx.learner.id, items);
    const meter = new UsageMeter();
    meter.add(usage, model);
    await deps.store.logUsage({
      ownerId: ctx.user.id,
      learnerId: ctx.learner.id,
      action: 'memory.extract',
      assistantId: null,
      model,
      inputTokens: meter.inputTokens,
      outputTokens: meter.outputTokens,
      status: 'ok',
    });
  } catch (error) {
    console.warn(`[ai-gateway] ${ctx.requestId} memory extraction skipped`, error instanceof Error ? error.message : error);
  }
}
