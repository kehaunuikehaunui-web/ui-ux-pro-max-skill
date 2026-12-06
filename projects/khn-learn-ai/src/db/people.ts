import type { AssistantId } from '@shared/contracts';

import { newId } from '@/lib/ids';

import type { DB, Learner, MemoryItem, MemoryKind, ParentalControls } from './types';
import { bool, int, nowIso, parseJson } from './util';

type LearnerRow = {
  id: string;
  owner_id: string;
  kind: string;
  display_name: string;
  birth_year: number;
  level: string;
  goals: string;
  subjects: string;
  daily_goal_xp: number;
  avatar_tone: string;
  memory_enabled: number;
  onboarded: number;
  updated_at: string;
  deleted_at: string | null;
};
const mapLearner = (r: LearnerRow): Learner => ({
  id: r.id,
  ownerId: r.owner_id,
  kind: r.kind as Learner['kind'],
  displayName: r.display_name,
  birthYear: r.birth_year,
  level: r.level as Learner['level'],
  goals: parseJson<string[]>(r.goals, []),
  subjects: parseJson<string[]>(r.subjects, []),
  dailyGoalXp: r.daily_goal_xp,
  avatarTone: r.avatar_tone as Learner['avatarTone'],
  memoryEnabled: bool(r.memory_enabled),
  onboarded: bool(r.onboarded),
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

/** `dirty`: the row has local edits to push to the server (account learners only). */
export async function upsertLearner(db: DB, l: Learner, dirty = false): Promise<void> {
  await db.runAsync(
    `INSERT INTO learners (id, owner_id, kind, display_name, birth_year, level, goals, subjects, daily_goal_xp, avatar_tone,
       memory_enabled, onboarded, updated_at, deleted_at, dirty)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET owner_id = excluded.owner_id, kind = excluded.kind, display_name = excluded.display_name,
       birth_year = excluded.birth_year, level = excluded.level, goals = excluded.goals, subjects = excluded.subjects,
       daily_goal_xp = excluded.daily_goal_xp, avatar_tone = excluded.avatar_tone, memory_enabled = excluded.memory_enabled,
       onboarded = excluded.onboarded, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, dirty = excluded.dirty`,
    l.id, l.ownerId, l.kind, l.displayName, l.birthYear, l.level, JSON.stringify(l.goals), JSON.stringify(l.subjects),
    l.dailyGoalXp, l.avatarTone, int(l.memoryEnabled), int(l.onboarded), l.updatedAt, l.deletedAt, int(dirty),
  );
}

/** Server rows never overwrite unpushed local edits of the same learner. */
export async function upsertLearnerFromServer(db: DB, l: Learner): Promise<void> {
  const local = await db.getFirstAsync<{ dirty: number }>('SELECT dirty FROM learners WHERE id = ?', l.id);
  if (local && bool(local.dirty)) return;
  await upsertLearner(db, l, false);
}

export async function listDirtyLearners(db: DB, ownerId: string): Promise<Learner[]> {
  const rows = await db.getAllAsync<LearnerRow>('SELECT * FROM learners WHERE owner_id = ? AND dirty = 1', ownerId);
  return rows.map(mapLearner);
}

export async function markLearnerClean(db: DB, id: string, updatedAt: string): Promise<void> {
  await db.runAsync('UPDATE learners SET dirty = 0 WHERE id = ? AND updated_at = ?', id, updatedAt);
}

export async function listLearners(db: DB, ownerId: string): Promise<Learner[]> {
  const rows = await db.getAllAsync<LearnerRow>(
    "SELECT * FROM learners WHERE owner_id = ? AND deleted_at IS NULL ORDER BY kind = 'self' DESC, display_name",
    ownerId,
  );
  return rows.map(mapLearner);
}

export async function getLearner(db: DB, id: string): Promise<Learner | null> {
  const r = await db.getFirstAsync<LearnerRow>('SELECT * FROM learners WHERE id = ?', id);
  return r ? mapLearner(r) : null;
}

export const GUEST_OWNER = 'guest';

/** The local-only learner used in guest mode (created on first use). */
export async function ensureGuestLearner(db: DB, defaults: { displayName: string; birthYear: number; level: Learner['level'] }): Promise<Learner> {
  const existing = await db.getFirstAsync<LearnerRow>("SELECT * FROM learners WHERE owner_id = ? AND kind = 'self'", GUEST_OWNER);
  if (existing) return mapLearner(existing);
  const learner: Learner = {
    id: newId(),
    ownerId: GUEST_OWNER,
    kind: 'self',
    displayName: defaults.displayName,
    birthYear: defaults.birthYear,
    level: defaults.level,
    goals: [],
    subjects: [],
    dailyGoalXp: 40,
    avatarTone: 'indigo',
    memoryEnabled: true,
    onboarded: false,
    updatedAt: nowIso(),
    deletedAt: null,
  };
  await upsertLearner(db, learner);
  return learner;
}

export async function updateLearnerLocal(db: DB, id: string, patch: Partial<Omit<Learner, 'id' | 'ownerId' | 'kind'>>): Promise<Learner | null> {
  const current = await getLearner(db, id);
  if (!current) return null;
  const next: Learner = { ...current, ...patch, updatedAt: nowIso() };
  await upsertLearner(db, next, current.ownerId !== GUEST_OWNER);
  return next;
}

// ------------------------------------------------------------------ parental controls
type ControlsRow = {
  learner_id: string;
  ai_enabled: number;
  allowed_assistants: string;
  daily_ai_messages: number;
  course_generation_enabled: number;
  image_upload_enabled: number;
  daily_minutes_limit: number | null;
  updated_at: string;
};

export async function upsertControls(db: DB, c: ParentalControls): Promise<void> {
  await db.runAsync(
    `INSERT INTO parental_controls (learner_id, ai_enabled, allowed_assistants, daily_ai_messages, course_generation_enabled,
       image_upload_enabled, daily_minutes_limit, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(learner_id) DO UPDATE SET ai_enabled = excluded.ai_enabled, allowed_assistants = excluded.allowed_assistants,
       daily_ai_messages = excluded.daily_ai_messages, course_generation_enabled = excluded.course_generation_enabled,
       image_upload_enabled = excluded.image_upload_enabled, daily_minutes_limit = excluded.daily_minutes_limit,
       updated_at = excluded.updated_at`,
    c.learnerId, int(c.aiEnabled), JSON.stringify(c.allowedAssistants), c.dailyAiMessages, int(c.courseGenerationEnabled),
    int(c.imageUploadEnabled), c.dailyMinutesLimit, c.updatedAt,
  );
}

export async function getControls(db: DB, learnerId: string): Promise<ParentalControls | null> {
  const r = await db.getFirstAsync<ControlsRow>('SELECT * FROM parental_controls WHERE learner_id = ?', learnerId);
  if (!r) return null;
  return {
    learnerId: r.learner_id,
    aiEnabled: bool(r.ai_enabled),
    allowedAssistants: parseJson<AssistantId[]>(r.allowed_assistants, []),
    dailyAiMessages: r.daily_ai_messages,
    courseGenerationEnabled: bool(r.course_generation_enabled),
    imageUploadEnabled: bool(r.image_upload_enabled),
    dailyMinutesLimit: r.daily_minutes_limit,
    updatedAt: r.updated_at,
  };
}

// ------------------------------------------------------------------ pedagogical memory
type MemoryRow = { id: string; learner_id: string; kind: string; content: string; source: string; created_at: string; updated_at: string };
const mapMemory = (r: MemoryRow): MemoryItem => ({
  id: r.id,
  learnerId: r.learner_id,
  kind: r.kind as MemoryKind,
  content: r.content,
  source: r.source as MemoryItem['source'],
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listMemory(db: DB, learnerId: string): Promise<MemoryItem[]> {
  const rows = await db.getAllAsync<MemoryRow>('SELECT * FROM learner_memory WHERE learner_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC', learnerId);
  return rows.map(mapMemory);
}

export async function addMemory(db: DB, learnerId: string, kind: MemoryKind, content: string, source: MemoryItem['source']): Promise<void> {
  const text = content.trim().slice(0, 280);
  if (text.length < 2) return;
  const dup = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM learner_memory WHERE learner_id = ? AND kind = ? AND lower(content) = lower(?) AND deleted_at IS NULL',
    learnerId, kind, text,
  );
  if (dup) return;
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO learner_memory (id, learner_id, kind, content, source, created_at, updated_at, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
    newId(), learnerId, kind, text, source, now, now,
  );
}

export async function deleteMemory(db: DB, id: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE learner_memory SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', now, now, id);
}

export async function clearMemory(db: DB, learnerId: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE learner_memory SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE learner_id = ? AND deleted_at IS NULL', now, now, learnerId);
}

const LEARNER_TABLES = [
  'course_progress',
  'quiz_attempts',
  'xp_events',
  'learner_badges',
  'flashcards',
  'flashcard_decks',
  'revision_sheets',
  'learner_memory',
  'daily_usage',
  'parental_controls',
] as const;

async function deleteLearnerRows(db: DB, learnerId: string): Promise<void> {
  for (const table of LEARNER_TABLES) await db.runAsync(`DELETE FROM ${table} WHERE learner_id = ?`, learnerId);
  await db.runAsync("DELETE FROM courses WHERE owner_learner_id = ? AND source <> 'official'", learnerId);
}

/** Removes a learner and all its local rows (after the server deleted it). */
export async function purgeLearnerData(db: DB, learnerId: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await deleteLearnerRows(db, learnerId);
    await db.runAsync('DELETE FROM learners WHERE id = ?', learnerId);
  });
}

/**
 * Removes every local row of an account (sign-out on a shared device). Pending
 * changes must have been pushed before: they are lost otherwise.
 */
export async function purgeOwnerData(db: DB, ownerId: string): Promise<void> {
  const learners = await db.getAllAsync<{ id: string }>('SELECT id FROM learners WHERE owner_id = ?', ownerId);
  await db.withTransactionAsync(async () => {
    for (const { id } of learners) await deleteLearnerRows(db, id);
    await db.runAsync('DELETE FROM learners WHERE owner_id = ?', ownerId);
    await db.runAsync('DELETE FROM meta WHERE key IN (?, ?)', `sync_cursor:${ownerId}`, `last_sync:${ownerId}`);
  });
}
