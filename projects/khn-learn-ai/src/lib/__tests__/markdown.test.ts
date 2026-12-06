import { markdownToPlainText, parseInline, parseMarkdown } from '../markdown';

describe('parseInline', () => {
  it('parses bold, italic and code', () => {
    expect(parseInline('Le **théorème** de *Pythagore* : `a² + b² = c²`')).toEqual([
      { text: 'Le ' },
      { text: 'théorème', bold: true },
      { text: ' de ' },
      { text: 'Pythagore', italic: true },
      { text: ' : ' },
      { text: 'a² + b² = c²', code: true },
    ]);
  });
  it('does not treat snake_case or lone stars as emphasis', () => {
    expect(parseInline('ma_variable_utile vaut 2 * 3')).toEqual([{ text: 'ma_variable_utile vaut 2 * 3' }]);
    expect(parseInline('def __init__(self)')).toEqual([{ text: 'def __init__(self)' }]);
  });
});

describe('parseMarkdown', () => {
  const src = [
    '# Titre',
    '',
    'Un paragraphe',
    'sur deux lignes.',
    '',
    '- point 1',
    '- point **2**',
    '  - sous-point',
    '',
    '1. premier',
    '2. second',
    '',
    '> À retenir',
    '',
    '```python',
    'print("bonjour")',
    '```',
    '',
    '| Mot | Traduction |',
    '|---|---|',
    '| chat | cat |',
    '',
    '---',
  ].join('\n');

  it('produces the expected block sequence', () => {
    const blocks = parseMarkdown(src);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'quote', 'code', 'table', 'rule']);
    const para = blocks[1];
    expect(para.type === 'paragraph' && para.inlines[0].text).toBe('Un paragraphe sur deux lignes.');
    const bullets = blocks[2];
    expect(bullets.type === 'list' && bullets.items.map((i) => i.depth)).toEqual([0, 0, 1]);
    const ordered = blocks[3];
    expect(ordered.type === 'list' && ordered.ordered && ordered.start).toBe(1);
    const code = blocks[5];
    expect(code.type === 'code' && code.lang).toBe('python');
    const table = blocks[6];
    expect(table.type === 'table' && table.rows[0][1][0].text).toBe('cat');
  });

  it('converts to plain text for speech', () => {
    expect(markdownToPlainText('## Bonjour\n\n- **un**\n- deux')).toBe('Bonjour\n\n• un\n• deux');
  });

  it('never throws on arbitrary input', () => {
    for (const s of ['', '```', '|', '> ', '#', '1.', '***', '| a |\n|--|']) expect(() => parseMarkdown(s)).not.toThrow();
  });
});
