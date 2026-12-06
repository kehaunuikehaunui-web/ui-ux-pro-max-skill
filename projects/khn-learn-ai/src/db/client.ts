import type { SQLiteDatabase } from 'expo-sqlite';

import { STARTER_CONTENT_VERSION, STARTER_COURSES, STARTER_SUBJECTS } from '@/content/starter';

import { contentUpdatedAt, saveCourse, upsertSubjects } from './content';
import { migrateDbIfNeeded } from './schema';
import type { DB } from './types';

let current: DB | null = null;

/** The app's database, opened once by <SQLiteProvider> (see src/app/_layout.tsx). */
export function getDb(): DB {
  if (!current) throw new Error('database_not_ready');
  return current;
}

export async function getMeta(db: DB, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setMeta(db: DB, key: string, value: string | null): Promise<void> {
  if (value === null) await db.runAsync('DELETE FROM meta WHERE key = ?', key);
  else await db.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

/**
 * Installs the courses bundled with the app so that the library works offline
 * from the very first launch. A newer copy already downloaded from the server
 * is never replaced by the bundled one.
 */
export async function installStarterContent(db: DB): Promise<void> {
  const installed = Number((await getMeta(db, 'starter_version')) ?? 0);
  if (installed >= STARTER_CONTENT_VERSION) return;
  await upsertSubjects(db, STARTER_SUBJECTS.map((s) => ({ ...s })));
  for (const course of STARTER_COURSES) {
    const local = await contentUpdatedAt(db, course.id);
    if (local && course.updatedAt && local > course.updatedAt) continue;
    await saveCourse(db, course, { bundled: true });
  }
  await setMeta(db, 'starter_version', String(STARTER_CONTENT_VERSION));
}

/** `onInit` of <SQLiteProvider>: migrations, bundled content, then exposes the handle. */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  await migrateDbIfNeeded(db);
  await installStarterContent(db);
  current = db;
}
