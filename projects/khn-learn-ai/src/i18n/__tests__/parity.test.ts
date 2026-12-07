import { frenchSpacing } from '@/lib/typography';

import en from '../locales/en';
import fr from '../locales/fr';

type Tree = { [key: string]: string | readonly string[] | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string | readonly string[]> {
  const out = new Map<string, string | readonly string[]>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string' || Array.isArray(v)) out.set(key, v as string | readonly string[]);
    else for (const [ck, cv] of flatten(v as Tree, key)) out.set(ck, cv);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

describe('i18n catalogues', () => {
  const frKeys = flatten(fr as unknown as Tree);
  const enKeys = flatten(en as unknown as Tree);

  it('have exactly the same keys', () => {
    const missingInEn = [...frKeys.keys()].filter((k) => !enKeys.has(k));
    const extraInEn = [...enKeys.keys()].filter((k) => !frKeys.has(k));
    expect({ missingInEn, extraInEn }).toEqual({ missingInEn: [], extraInEn: [] });
  });

  it('use the same interpolation placeholders', () => {
    const mismatches: string[] = [];
    for (const [key, frValue] of frKeys) {
      const enValue = enKeys.get(key);
      if (typeof frValue !== 'string' || typeof enValue !== 'string') continue;
      if (placeholders(frValue).join() !== placeholders(enValue).join()) mismatches.push(key);
    }
    expect(mismatches).toEqual([]);
  });

  it('have no empty strings', () => {
    const empty = [...frKeys, ...enKeys].filter(([, v]) => typeof v === 'string' && v.trim() === '');
    expect(empty.map(([k]) => k)).toEqual([]);
  });

  it('French strings keep ; : ! ? » on the line of their word (no-break spaces)', () => {
    const loose = [...frKeys]
      .flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as const] : v.map((s, i) => [`${k}.${i}`, s] as const)))
      .filter(([, v]) => frenchSpacing(v) !== v);
    expect(loose.map(([k]) => k)).toEqual([]);
  });

  it('keep array lengths aligned', () => {
    for (const [key, frValue] of frKeys) {
      const enValue = enKeys.get(key);
      if (Array.isArray(frValue)) expect([key, (enValue as readonly string[]).length]).toEqual([key, frValue.length]);
    }
  });
});
