import { frenchSpacing } from '../typography';

const NBSP = ' ';

describe('frenchSpacing', () => {
  it('glues high punctuation and guillemets to their word', () => {
    expect(frenchSpacing('Prêt ? Alors : on commence ; vite !')).toBe(`Prêt${NBSP}? Alors${NBSP}: on commence${NBSP}; vite${NBSP}!`);
    expect(frenchSpacing('« Bonjour »')).toBe(`«${NBSP}Bonjour${NBSP}»`);
    expect(frenchSpacing('**Attention :** texte')).toBe(`**Attention${NBSP}:** texte`);
  });

  it('leaves operators, table rules and English text alone', () => {
    expect(frenchSpacing('a != b et x := 2')).toBe('a != b et x := 2');
    expect(frenchSpacing('| :--- | ---: |')).toBe('| :--- | ---: |');
    expect(frenchSpacing('Ready? Go: now!')).toBe('Ready? Go: now!');
  });

  it('is idempotent', () => {
    const once = frenchSpacing('Pourquoi ? Parce que : voilà !');
    expect(frenchSpacing(once)).toBe(once);
  });
});
