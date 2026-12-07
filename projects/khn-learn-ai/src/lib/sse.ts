/**
 * Incremental server-sent-events parser (the AI gateway streams chat answers
 * as `data: <json>\n\n` blocks; `: ping` comment lines keep the connection alive).
 */
export class SseParser<T = unknown> {
  private buffer = '';

  /** Feeds a decoded text chunk and returns the complete events it closed. */
  push(chunk: string): T[] {
    this.buffer += chunk.replace(/\r\n/g, '\n');
    const events: T[] = [];
    let index = this.buffer.indexOf('\n\n');
    while (index >= 0) {
      const event = parseBlock<T>(this.buffer.slice(0, index));
      if (event !== undefined) events.push(event);
      this.buffer = this.buffer.slice(index + 2);
      index = this.buffer.indexOf('\n\n');
    }
    return events;
  }

  /** Returns the last event if the stream ended without a trailing blank line. */
  flush(): T[] {
    const event = parseBlock<T>(this.buffer);
    this.buffer = '';
    return event === undefined ? [] : [event];
  }
}

function parseBlock<T>(block: string): T | undefined {
  const data = block
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(line.startsWith('data: ') ? 6 : 5))
    .join('\n');
  if (!data) return undefined;
  try {
    return JSON.parse(data) as T;
  } catch {
    return undefined;
  }
}
