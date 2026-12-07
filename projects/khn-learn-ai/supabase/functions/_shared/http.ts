/**
 * HTTP helpers shared by the Edge Functions: CORS, JSON responses and a small
 * server-sent-events writer that never throws once the client is gone.
 */

export const corsHeaders: Record<string, string> = {
  // Requests are authenticated with a bearer token (no cookies), so any origin may call.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

/** Reads the body as text without accepting more than `maxBytes` (protects memory and token costs). */
export async function readBodyText(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') ?? 'NaN');
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export type SseWriter = {
  /** Sends one `data:` event. Returns false once the client has disconnected. */
  send(event: unknown): boolean;
  /** Comment line that keeps proxies from closing an idle connection. */
  ping(): boolean;
  close(): void;
  readonly closed: boolean;
};

/**
 * Creates an SSE response. `run` receives the writer and an AbortSignal that
 * fires when the client disconnects; the stream is closed when `run` settles.
 */
export function sseResponse(
  run: (writer: SseWriter, signal: AbortSignal) => Promise<void>,
  opts: { keepAliveMs?: number; headers?: Record<string, string> } = {},
): Response {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const enqueue = (chunk: string): boolean => {
    if (closed || !controllerRef) return false;
    try {
      controllerRef.enqueue(encoder.encode(chunk));
      return true;
    } catch {
      closed = true;
      abort.abort();
      return false;
    }
  };

  const writer: SseWriter = {
    send: (event) => enqueue(`data: ${JSON.stringify(event)}\n\n`),
    ping: () => enqueue(': ping\n\n'),
    close: () => {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
      if (closed) return;
      closed = true;
      try {
        controllerRef?.close();
      } catch {
        // already closed by the runtime
      }
    },
    get closed() {
      return closed;
    },
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      timer = setInterval(() => writer.ping(), opts.keepAliveMs ?? 15_000);
      run(writer, abort.signal)
        .catch((error) => console.error('[sse] unhandled error', error instanceof Error ? error.message : error))
        .finally(() => writer.close());
    },
    cancel() {
      closed = true;
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
      abort.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      ...(opts.headers ?? {}),
    },
  });
}

/** Parses an SSE payload (used by tests and mirrored by the app's stream reader). */
export function parseSse(text: string): unknown[] {
  const events: unknown[] = [];
  for (const block of text.split('\n\n')) {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => line.slice(6))
      .join('\n');
    if (data) events.push(JSON.parse(data));
  }
  return events;
}
