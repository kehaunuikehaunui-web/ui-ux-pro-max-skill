import type { ChatStreamEvent } from '@shared/contracts';

import { chatReducer, initialChatState, rowToMessage, type ChatMessage, type ChatState } from '../chat';
import { AppError } from '../errors';

const user = (text: string, id = 'u1'): ChatMessage => ({
  localId: id,
  serverId: null,
  role: 'user',
  text,
  attachments: [],
  status: 'done',
  notice: null,
  moderated: false,
  support: false,
});

function run(state: ChatState, ...events: ChatStreamEvent[]): ChatState {
  return events.reduce((s, event) => chatReducer(s, { type: 'event', event }), state);
}

const sent = chatReducer(initialChatState, { type: 'send', user: user('Bonjour'), assistantLocalId: 'a1' });

describe('chatReducer', () => {
  it('adds the user message and a streaming placeholder', () => {
    expect(sent.pending).toBe(true);
    expect(sent.messages.map((m) => [m.role, m.status])).toEqual([
      ['user', 'done'],
      ['assistant', 'streaming'],
    ]);
  });

  it('streams deltas and completes on done', () => {
    const s = run(
      sent,
      { type: 'meta', conversationId: 'c1', assistantId: 'teacher', model: 'm' },
      { type: 'delta', text: 'Bon' },
      { type: 'delta', text: 'jour !' },
      { type: 'done', messageId: 'srv-1', stopReason: 'end_turn', moderated: false },
    );
    expect(s.conversationId).toBe('c1');
    expect(s.pending).toBe(false);
    expect(s.messages[1]).toMatchObject({ text: 'Bonjour !', status: 'done', serverId: 'srv-1', notice: null, support: false });
  });

  it('replaces the text on refusal and marks the notice', () => {
    const s = run(sent, { type: 'delta', text: 'partial' }, { type: 'replace', text: 'Je ne peux pas.', reason: 'refusal' }, { type: 'done', messageId: 'x', stopReason: 'refusal', moderated: false });
    expect(s.messages[1]).toMatchObject({ text: 'Je ne peux pas.', notice: 'refusal', moderated: false });
  });

  it('flags moderated answers and support answers differently', () => {
    const moderated = run(sent, { type: 'delta', text: 'Revenons aux cours.' }, { type: 'done', messageId: 'x', stopReason: 'end_turn', moderated: true });
    expect(moderated.messages[1]).toMatchObject({ notice: 'moderation', moderated: true, support: false });
    const support = run(sent, { type: 'delta', text: 'Appelle le 3114' }, { type: 'done', messageId: 'y', stopReason: 'support', moderated: true });
    expect(support.messages[1]).toMatchObject({ support: true, notice: null });
  });

  it('rolls back a turn that failed before any answer', () => {
    const s = run(sent, { type: 'error', error: 'rate_limited', message: 'assistant_daily_limit' });
    expect(s.messages).toHaveLength(0);
    expect(s.pending).toBe(false);
    expect(s.error).toBeInstanceOf(AppError);
    expect(s.error?.code).toBe('rate_limited');
  });

  it('keeps a partial answer when the stream breaks', () => {
    const s = chatReducer(run(sent, { type: 'delta', text: 'Début' }), { type: 'end' });
    expect(s.messages[1]).toMatchObject({ text: 'Début', status: 'error' });
    expect(s.error?.code).toBe('network');
  });

  it('ignores the end of a completed stream', () => {
    const done = run(sent, { type: 'delta', text: 'ok' }, { type: 'done', messageId: 'x', stopReason: 'end_turn', moderated: false });
    expect(chatReducer(done, { type: 'end' })).toBe(done);
  });

  it('maps thrown errors and unknown failures', () => {
    expect(chatReducer(sent, { type: 'fail', error: new AppError('offline') }).error?.code).toBe('offline');
    expect(chatReducer(sent, { type: 'fail', error: new Error('boom') }).error?.code).toBe('network');
  });

  it('stop keeps the partial text, or drops an empty placeholder', () => {
    const partial = chatReducer(run(sent, { type: 'delta', text: 'Début' }), { type: 'stopped' });
    expect(partial.messages[1].status).toBe('stopped');
    const empty = chatReducer(sent, { type: 'stopped' });
    expect(empty.messages.map((m) => m.role)).toEqual(['user']);
    expect(empty.pending).toBe(false);
  });

  it('load and reset replace the whole state', () => {
    const loaded = chatReducer(sent, { type: 'load', conversationId: 'c9', messages: [user('a', 'x')] });
    expect(loaded).toMatchObject({ conversationId: 'c9', pending: false, error: null });
    expect(chatReducer(loaded, { type: 'reset' })).toEqual(initialChatState);
  });
});

describe('rowToMessage', () => {
  const base = { id: 'm1', content: 'texte', attachments: [], moderated: false, model: 'claude' };

  it('recognises the stored support answer (moderated, no model)', () => {
    expect(rowToMessage({ ...base, role: 'assistant', moderated: true, model: null })).toMatchObject({ support: true, notice: null });
  });

  it('marks a moderated model answer', () => {
    expect(rowToMessage({ ...base, role: 'assistant', moderated: true })).toMatchObject({ support: false, notice: 'moderation' });
  });

  it('keeps only valid attachment metadata', () => {
    const m = rowToMessage({ ...base, role: 'user', attachments: [{ kind: 'pdf', name: 'cours.pdf' }, { kind: 'exe' }, null, { kind: 'image' }] });
    expect(m.attachments).toEqual([{ kind: 'pdf', name: 'cours.pdf' }, { kind: 'image' }]);
  });
});
