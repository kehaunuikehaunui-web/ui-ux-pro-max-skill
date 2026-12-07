import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import type { AssistantId, ChatRequest } from '@shared/contracts';

import { newId } from '@/lib/ids';
import { queryClient } from '@/lib/query';
import { streamChat } from '@/services/ai';
import type { PickedAttachment } from '@/services/attachments';
import { chatReducer, initialChatState, loadConversation, type ChatMessage } from '@/services/chat';

type Options = {
  learnerId: string | null;
  assistantId: AssistantId;
  /** Existing conversation to resume (loaded from the server). */
  conversationId?: string | null;
  context?: ChatRequest['context'];
};

export type SendResult = {
  /** The turn failed before any answer: the screen puts the text and files back in the composer. */
  restore: boolean;
  /** Final answer of a completed turn (read aloud by the voice screen). */
  reply: { text: string; support: boolean } | null;
};

/** One conversation with an assistant: streaming, stop, resume, errors. */
export function useChat({ learnerId, assistantId, conversationId, context }: Options) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const [loading, setLoading] = useState(!!conversationId);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    loadConversation(conversationId)
      .then((messages) => {
        if (!cancelled) dispatch({ type: 'load', conversationId, messages });
      })
      .catch((error: unknown) => {
        if (!cancelled) dispatch({ type: 'fail', error });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  // Leaving the screen stops the stream (the gateway then cancels the model call).
  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string, picked: PickedAttachment[] = []): Promise<SendResult> => {
      const message = text.trim();
      if (!learnerId || !message || abortRef.current) return { restore: false, reply: null };
      const controller = new AbortController();
      abortRef.current = controller;
      const user: ChatMessage = {
        localId: newId(),
        serverId: null,
        role: 'user',
        text: message,
        attachments: picked.map((p) => ({ kind: p.attachment.kind, name: p.label })),
        status: 'done',
        notice: null,
        moderated: false,
        support: false,
      };
      dispatch({ type: 'send', user, assistantLocalId: newId() });
      let answered = false;
      let failed = false;
      let finished = false;
      let replyText = '';
      let reply: SendResult['reply'] = null;
      try {
        await streamChat(
          {
            learnerId,
            assistantId,
            conversationId: state.conversationId,
            message,
            attachments: picked.length > 0 ? picked.map((p) => p.attachment) : undefined,
            context,
          },
          (event) => {
            if (event.type === 'delta' || event.type === 'replace') answered = true;
            if (event.type === 'delta') replyText += event.text;
            if (event.type === 'replace') replyText = event.text;
            if (event.type === 'done') reply = { text: replyText, support: event.stopReason === 'support' };
            if (event.type === 'error') failed = true;
            if (event.type === 'done' || event.type === 'error') finished = true;
            dispatch({ type: 'event', event });
          },
          controller.signal,
        );
        // Body closed without `done`: the connection dropped (the reducer reports a network error).
        if (!finished) failed = true;
        dispatch({ type: 'end' });
      } catch (error) {
        if (controller.signal.aborted) {
          dispatch({ type: 'stopped' });
        } else {
          failed = true;
          dispatch({ type: 'fail', error });
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      }
      return { restore: failed && !answered, reply };
    },
    [learnerId, assistantId, state.conversationId, context],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    dispatch({ type: 'reset' });
  }, []);

  const clearError = useCallback(() => dispatch({ type: 'clearError' }), []);

  return { ...state, loading, send, stop, reset, clearError };
}
