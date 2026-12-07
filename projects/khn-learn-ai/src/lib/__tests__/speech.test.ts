import { splitForSpeech } from '../speech';

describe('splitForSpeech', () => {
  it('keeps a short text in one utterance', () => {
    expect(splitForSpeech('Bonjour. Comment vas-tu ?')).toEqual(['Bonjour. Comment vas-tu ?']);
  });

  it('splits long texts on sentence boundaries under the limit', () => {
    const sentence = 'Une phrase assez longue pour remplir le tampon. ';
    const text = sentence.repeat(20).trim();
    const chunks = splitForSpeech(text, 200);
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c) => {
      expect(c.length).toBeLessThanOrEqual(200);
      expect(c.endsWith('.')).toBe(true);
    });
    expect(chunks.join(' ')).toBe(text);
  });

  it('cuts a single oversized sentence on spaces', () => {
    const text = Array.from({ length: 120 }, (_, i) => `mot${i}`).join(' ');
    const chunks = splitForSpeech(text, 100);
    chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(100));
    expect(chunks.join(' ')).toBe(text);
  });

  it('returns nothing for empty text', () => {
    expect(splitForSpeech('')).toEqual([]);
  });
});
