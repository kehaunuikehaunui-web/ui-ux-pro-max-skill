/**
 * Chat state: a pure reducer that applies the gateway's stream events
 * (meta, delta…, replace?, done | error) to the message list, plus the
 * Supabase reads for conversation history (RLS: owner of the learner only).
 */
import type { AiErrorCode, AssistantId, ChatStreamEvent } from '@shared/contracts';

import { isOnline } from '@/lib/network';
import { queryClient } from '@/lib/query';
import { requireSupabase } from '@/lib/supabase';

import { toAppError } from './ai';
import { AppError } from './errors';

export type AttachmentMeta = { kind: 'image' | 'pdf' | 'text'; name?: string };

export type ChatMessage = {
  localId: string;
  /** Server id, needed to report a message (null until `done`). */
  serverId: string | null;
  role: 'user' | 'assistant';
  text: string;
  attachments: AttachmentMeta[];
  status: 'streaming' | 'done' | 'stopped' | 'error';
  /** Replaced by a safety message (moderation) or a refusal notice. */
  notice: 'moderation' | 'refusal' | 'empty' | null;
  moderated: boolean;
  /** Fixed support answer with help lines (distress signal from a minor). */
  support: boolean;
};

export type ChatState = {
  conversationId: string | null;
  messages: ChatMessage[];
  pending: boolean;
  error: AppError | null;
};

export type ChatAction =
  | { type: 'load'; conversationId: string; messages: ChatMessage[] }
  | { type: 'reset' }
  | { type: 'send'; user: ChatMessage; assistantLocalId: string }
  | { type: 'event'; event: ChatStreamEvent }
  /** The stream ended (body closed) — normal after `done`, a dropped connection otherwise. */
  | { type: 'end' }
  | { type: 'stopped' }
  | { type: 'fail'; error: unknown }
  | { type: 'clearError' };

export const initialChatState: ChatState = { conversationId: null, messages: [], pending: false, error: null };

function updateStreaming(state: ChatState, patch: (m: ChatMessage) => ChatMessage): ChatState {
  const index = state.messages.findLastIndex((m) => m.role === 'assistant' && m.status === 'streaming');
  if (index < 0) return state;
  const messages = state.messages.slice();
  messages[index] = patch(messages[index]);
  return { ...state, messages };
}

function asAppError(error: unknown): AppError {
  return error instanceof AppError ? error : new AppError('network');
}

/** Ends the current turn with an error. A turn with no answer at all is removed (the screen restores the draft). */
function failTurn(state: ChatState, error: AppError): ChatState {
  const index = state.messages.findLastIndex((m) => m.role === 'assistant' && m.status === 'streaming');
  if (index < 0) return { ...state, pending: false, error };
  const assistant = state.messages[index];
  if (assistant.text.length > 0) {
    const messages = state.messages.slice();
    messages[index] = { ...assistant, status: 'error' };
    return { ...state, messages, pending: false, error };
  }
  const user = index > 0 && state.messages[index - 1].role === 'user' ? state.messages[index - 1] : null;
  const messages = state.messages.filter((m) => m !== assistant && m !== user);
  return { ...state, messages, pending: false, error };
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'load':
      return { ...initialChatState, conversationId: action.conversationId, messages: action.messages };
    case 'reset':
      return initialChatState;
    case 'send': {
      const assistant: ChatMessage = {
        localId: action.assistantLocalId,
        serverId: null,
        role: 'assistant',
        text: '',
        attachments: [],
        status: 'streaming',
        notice: null,
        moderated: false,
        support: false,
      };
      return { ...state, messages: [...state.messages, action.user, assistant], pending: true, error: null };
    }
    case 'event': {
      const e = action.event;
      switch (e.type) {
        case 'meta':
          return { ...state, conversationId: e.conversationId };
        case 'delta':
          return updateStreaming(state, (m) => ({ ...m, text: m.text + e.text }));
        case 'replace':
          return updateStreaming(state, (m) => ({ ...m, text: e.text, notice: e.reason, moderated: m.moderated || e.reason === 'moderation' }));
        case 'done': {
          const next = updateStreaming(state, (m) => ({
            ...m,
            status: 'done',
            serverId: e.messageId,
            moderated: m.moderated || e.moderated,
            support: e.stopReason === 'support',
            notice: m.notice ?? (e.moderated && e.stopReason !== 'support' ? 'moderation' : null),
          }));
          return { ...next, pending: false };
        }
        case 'error':
          return failTurn(state, toAppError(500, { error: e.error as AiErrorCode, message: e.message }));
      }
      return state;
    }
    case 'end':
      return state.pending ? failTurn(state, new AppError('network')) : state;
    case 'stopped': {
      const index = state.messages.findLastIndex((m) => m.role === 'assistant' && m.status === 'streaming');
      if (index < 0) return { ...state, pending: false };
      const assistant = state.messages[index];
      const messages =
        assistant.text.length > 0
          ? state.messages.map((m, i) => (i === index ? { ...m, status: 'stopped' as const } : m))
          : state.messages.filter((_, i) => i !== index);
      return { ...state, messages, pending: false };
    }
    case 'fail':
      return failTurn(state, asAppError(action.error));
    case 'clearError':
      return { ...state, error: null };
  }
}

// ---------------------------------------------------------------------------
// History (server)
// ---------------------------------------------------------------------------

type MessageRow = { id: string; role: 'user' | 'assistant'; content: string; attachments: unknown; moderated: boolean; model: string | null };

function toAttachmentMeta(value: unknown): AttachmentMeta[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((a): a is { kind: AttachmentMeta['kind']; name?: unknown } => !!a && typeof a === 'object' && ['image', 'pdf', 'text'].includes((a as { kind?: string }).kind ?? ''))
    .map((a) => ({ kind: a.kind, ...(typeof a.name === 'string' ? { name: a.name } : {}) }));
}

export function rowToMessage(row: MessageRow): ChatMessage {
  return {
    localId: row.id,
    serverId: row.id,
    role: row.role,
    text: row.content,
    attachments: toAttachmentMeta(row.attachments),
    status: 'done',
    // The gateway stores its fixed support answer as moderated with no model.
    support: row.role === 'assistant' && row.moderated && row.model === null,
    notice: row.role === 'assistant' && row.moderated && row.model !== null ? 'moderation' : null,
    moderated: row.moderated,
  };
}

/** Messages of one conversation, oldest first (needs a connection: history is not stored on the device). */
export async function loadConversation(conversationId: string): Promise<ChatMessage[]> {
  if (!(await isOnline())) throw new AppError('offline');
  const { data, error } = await requireSupabase()
    .from('messages')
    .select('id, role, content, attachments, moderated, model')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data as MessageRow[]).map(rowToMessage);
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const { error } = await requireSupabase().from('conversations').delete().eq('id', conversationId);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: ['conversations'] });
}

export type AssistantStatus = { id: AssistantId; enabled: boolean };

/** Assistants switched off by an administrator (readable by every signed-in user). */
export async function fetchAssistantsStatus(): Promise<Record<string, boolean>> {
  const { data, error } = await requireSupabase().from('assistants_config').select('id, enabled');
  if (error) throw error;
  return Object.fromEntries((data as AssistantStatus[]).map((a) => [a.id, a.enabled]));
}
