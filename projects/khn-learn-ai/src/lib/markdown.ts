/**
 * Minimal, safe Markdown subset parser for lessons, sheets and AI answers.
 * Supports: headings (#..###), paragraphs, **bold**, *italic*, `code`,
 * fenced code blocks, bullet/numbered lists (2 levels), > quotes, --- rules
 * and pipe tables. No HTML, no links execution, no images: output is plain data.
 */
export type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean };
export type ListItem = { inlines: Inline[]; depth: 0 | 1 };
export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; inlines: Inline[] }
  | { type: 'paragraph'; inlines: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'code'; lang: string | null; text: string }
  | { type: 'quote'; inlines: Inline[] }
  | { type: 'rule' }
  | { type: 'table'; header: Inline[][]; rows: Inline[][][] };

// Only `*`-based emphasis: `_`/`__` are ignored so identifiers like snake_case or __init__ stay intact
// (and no lookbehind / Unicode property escapes, for Hermes compatibility).
const INLINE_TOKEN = /(\*\*\*[^*\n]+?\*\*\*|\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\s][^*\n]*?\*)/;

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let rest = src;
  while (rest.length > 0) {
    const m = INLINE_TOKEN.exec(rest);
    if (!m || m.index === undefined) {
      out.push({ text: rest });
      break;
    }
    if (m.index > 0) out.push({ text: rest.slice(0, m.index) });
    const tok = m[0];
    if (tok.startsWith('***')) out.push({ text: tok.slice(3, -3), bold: true, italic: true });
    else if (tok.startsWith('**')) out.push({ text: tok.slice(2, -2), bold: true });
    else if (tok.startsWith('`')) out.push({ text: tok.slice(1, -1), code: true });
    else out.push({ text: tok.slice(1, -1), italic: true });
    rest = rest.slice(m.index + tok.length);
  }
  // merge adjacent plain segments
  return out.reduce<Inline[]>((acc, seg) => {
    const prev = acc[acc.length - 1];
    if (prev && !prev.bold && !prev.italic && !prev.code && !seg.bold && !seg.italic && !seg.code) prev.text += seg.text;
    else acc.push({ ...seg });
    return acc;
  }, []);
}

const BULLET = /^(\s*)[-*+•]\s+(.*)$/;
const ORDERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function splitRow(line: string): Inline[][] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => parseInline(cell.trim()));
}

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', inlines: parseInline(paragraph.join(' ').trim()) });
      paragraph = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flushParagraph();
      const lang = trimmed.slice(3).trim() || null;
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++]);
      blocks.push({ type: 'code', lang, text: body.join('\n') });
      continue;
    }
    if (!trimmed) {
      flushParagraph();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      const level = Math.min(3, heading[1].length) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, inlines: parseInline(heading[2].replace(/\s*#+\s*$/, '')) });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: 'rule' });
      continue;
    }
    if (trimmed.startsWith('>')) {
      flushParagraph();
      const quote: string[] = [trimmed.replace(/^>\s?/, '')];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('>')) quote.push(lines[++i].trim().replace(/^>\s?/, ''));
      blocks.push({ type: 'quote', inlines: parseInline(quote.join(' ')) });
      continue;
    }
    if (trimmed.startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      flushParagraph();
      const header = splitRow(trimmed);
      i++; // separator
      const rows: Inline[][][] = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) rows.push(splitRow(lines[++i]));
      blocks.push({ type: 'table', header, rows });
      continue;
    }
    const bullet = BULLET.exec(line);
    const ordered = ORDERED.exec(line);
    if (bullet || ordered) {
      flushParagraph();
      const isOrdered = !bullet;
      const items: ListItem[] = [];
      const start = ordered ? Number(ordered[2]) : 1;
      let j = i;
      while (j < lines.length) {
        const b = BULLET.exec(lines[j]);
        const o = ORDERED.exec(lines[j]);
        const m = b ?? o;
        if (m) {
          const indent = m[1].length;
          const text = b ? b[2] : (o as RegExpExecArray)[3];
          // a top-level item of the other list kind ends this list
          if (indent < 2 && (isOrdered ? !!b : !!o)) break;
          items.push({ inlines: parseInline(text), depth: indent >= 2 ? 1 : 0 });
          j++;
        } else if (lines[j].trim() && /^\s{2,}/.test(lines[j]) && items.length) {
          const last = items[items.length - 1];
          last.inlines = parseInline(
            last.inlines.map((s) => (s.bold ? `**${s.text}**` : s.italic ? `*${s.text}*` : s.code ? `\`${s.text}\`` : s.text)).join('') +
              ' ' +
              lines[j].trim(),
          );
          j++;
        } else break;
      }
      blocks.push({ type: 'list', ordered: isOrdered, start, items });
      i = j - 1;
      continue;
    }
    paragraph.push(trimmed);
  }
  flushParagraph();
  return blocks;
}

/** Plain text (for speech synthesis, previews and copy). */
export function markdownToPlainText(src: string): string {
  return parseMarkdown(src)
    .map((b) => {
      const join = (inl: Inline[]) => inl.map((s) => s.text).join('');
      switch (b.type) {
        case 'heading':
        case 'paragraph':
        case 'quote':
          return join(b.inlines);
        case 'list':
          return b.items.map((it, k) => (b.ordered ? `${b.start + k}. ` : '• ') + join(it.inlines)).join('\n');
        case 'code':
          return b.text;
        case 'table':
          return [b.header, ...b.rows].map((r) => r.map(join).join(' | ')).join('\n');
        case 'rule':
          return '';
      }
    })
    .filter(Boolean)
    .join('\n\n');
}
