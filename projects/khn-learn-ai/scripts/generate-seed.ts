/**
 * Regenerates the starter-course block of supabase/seed.sql from
 * src/content/starter. Run with `npm run seed:generate` (Node >= 22.18 strips
 * the TypeScript types natively; no build step).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { STARTER_COURSES } from '../src/content/starter/index.ts';
import { starterSeedSql, withStarterBlock } from '../src/content/starter/seed-sql.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seedPath = join(root, 'supabase', 'seed.sql');
const current = readFileSync(seedPath, 'utf8');
const next = withStarterBlock(current, starterSeedSql(STARTER_COURSES));
if (next === current) {
  console.log('seed.sql already up to date');
} else {
  writeFileSync(seedPath, next);
  console.log(`seed.sql updated: ${STARTER_COURSES.length} starter courses`);
}
