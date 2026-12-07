import { SseParser } from '../sse';

describe('SseParser', () => {
  it('parses events split across arbitrary chunks and ignores pings', () => {
    const parser = new SseParser<{ type: string; text?: string }>();
    const stream = ': ping\n\ndata: {"type":"meta"}\n\ndata: {"type":"delta","text":"Bon"}\n\ndata: {"type":"delta","text":"jour"}\n\ndata: {"type":"done"}\n\n';
    const events: Array<{ type: string; text?: string }> = [];
    for (let i = 0; i < stream.length; i += 7) events.push(...parser.push(stream.slice(i, i + 7)));
    events.push(...parser.flush());
    expect(events.map((e) => e.type)).toEqual(['meta', 'delta', 'delta', 'done']);
    expect(events.filter((e) => e.type === 'delta').map((e) => e.text).join('')).toBe('Bonjour');
  });

  it('handles CRLF line endings, a missing final blank line and invalid JSON', () => {
    const parser = new SseParser<{ type: string }>();
    expect(parser.push('data: {"type":"a"}\r\n\r\ndata: not-json\n\n')).toEqual([{ type: 'a' }]);
    expect(parser.push('data: {"type":"b"}')).toEqual([]);
    expect(parser.flush()).toEqual([{ type: 'b' }]);
  });
});
