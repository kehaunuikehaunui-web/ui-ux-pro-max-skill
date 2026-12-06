import type { AssistantId } from '@shared/contracts';

import type { DB, Learner } from './types';
import { upsertControls, upsertLearnerFromServer } from './people';
import { bool } from './util';

/**
 * Offline sync payloads. Local rows flagged `dirty = 1` are pushed with the
 * `sync_push` RPC; rows are marked clean only if unchanged since they were read.
 */
type Row = Record<string, unknown>;

export type PushPayload = {
  course_progress: Row[];
  quiz_attempts: Row[];
  xp_events: Row[];
  learner_badges: Row[];
  flashcard_decks: Row[];
  flashcards: Row[];
  revision_sheets: Row[];
  learner_memory: Row[];
};

const TABLES: Array<{ name: keyof PushPayload; json?: string[]; bools?: string[]; key: string[] }> = [
  { name: 'course_progress', json: ['completed_lessons'], key: ['learner_id', 'course_id'] },
  { name: 'quiz_attempts', json: ['outcomes'], key: ['id'] },
  { name: 'xp_events', key: ['id'] },
  { name: 'learner_badges', key: ['learner_id', 'badge_id'] },
  { name: 'flashcard_decks', key: ['id'] },
  { name: 'flashcards', key: ['id'] },
  { name: 'revision_sheets', key: ['id'] },
  { name: 'learner_memory', key: ['id'] },
];

export function emptyPayload(): PushPayload {
  return { course_progress: [], quiz_attempts: [], xp_events: [], learner_badges: [], flashcard_decks: [], flashcards: [], revision_sheets: [], learner_memory: [] };
}

export function payloadSize(p: PushPayload): number {
  return Object.values(p).reduce((n, rows) => n + rows.length, 0);
}

/** Dirty rows of the given learners (only server-known learners can be pushed). */
export async function collectDirty(db: DB, learnerIds: string[], limitPerTable = 500): Promise<PushPayload> {
  const payload = emptyPayload();
  if (learnerIds.length === 0) return payload;
  const ph = learnerIds.map(() => '?').join(',');
  for (const t of TABLES) {
    const rows = await db.getAllAsync<Row>(
      `SELECT * FROM ${t.name} WHERE dirty = 1 AND learner_id IN (${ph}) LIMIT ${limitPerTable}`,
      ...learnerIds,
    );
    payload[t.name] = rows.map((r) => {
      const out: Row = { ...r };
      delete out.dirty;
      for (const col of t.json ?? []) out[col] = typeof r[col] === 'string' ? JSON.parse(r[col] as string) : r[col];
      return out;
    });
  }
  return payload;
}

/** Clears the dirty flag of pushed rows that did not change meanwhile. */
export async function markClean(db: DB, pushed: PushPayload): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const t of TABLES) {
      for (const r of pushed[t.name]) {
        const where = t.key.map((k) => `${k} = ?`).join(' AND ');
        const params = t.key.map((k) => r[k] as string);
        if ('updated_at' in r) {
          await db.runAsync(`UPDATE ${t.name} SET dirty = 0 WHERE ${where} AND updated_at = ?`, ...params, r.updated_at as string);
        } else {
          await db.runAsync(`UPDATE ${t.name} SET dirty = 0 WHERE ${where}`, ...params);
        }
      }
    }
  });
}

export type PullPayload = {
  server_time: string;
  learners: Row[];
  parental_controls: Row[];
  course_progress: Row[];
  quiz_attempts: Row[];
  xp_events: Row[];
  learner_badges: Row[];
  flashcard_decks: Row[];
  flashcards: Row[];
  revision_sheets: Row[];
  learner_memory: Row[];
};

const s = (v: unknown) => (v === null || v === undefined ? null : String(v));
const n = (v: unknown, d = 0) => (v === null || v === undefined || v === '' ? d : Number(v));

/**
 * Applies server rows locally. Server rows never overwrite a local row that is
 * dirty and newer (the next push will reconcile); ledgers are insert-or-ignore.
 */
export async function applyPull(db: DB, data: PullPayload): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const r of data.learners ?? []) {
      const learner: Learner = {
        id: String(r.id),
        ownerId: String(r.owner_id),
        kind: r.kind as Learner['kind'],
        displayName: String(r.display_name),
        birthYear: n(r.birth_year),
        level: r.level as Learner['level'],
        goals: (r.goals as string[]) ?? [],
        subjects: (r.subjects as string[]) ?? [],
        dailyGoalXp: n(r.daily_goal_xp, 40),
        avatarTone: (r.avatar_tone as Learner['avatarTone']) ?? 'indigo',
        memoryEnabled: bool(r.memory_enabled),
        onboarded: bool(r.onboarded),
        updatedAt: String(r.updated_at),
        deletedAt: s(r.deleted_at),
      };
      await upsertLearnerFromServer(db, learner);
    }
    for (const r of data.parental_controls ?? []) {
      await upsertControls(db, {
        learnerId: String(r.learner_id),
        aiEnabled: bool(r.ai_enabled),
        allowedAssistants: (r.allowed_assistants as AssistantId[]) ?? [],
        dailyAiMessages: n(r.daily_ai_messages, 30),
        courseGenerationEnabled: bool(r.course_generation_enabled),
        imageUploadEnabled: bool(r.image_upload_enabled),
        dailyMinutesLimit: r.daily_minutes_limit === null || r.daily_minutes_limit === undefined ? null : n(r.daily_minutes_limit),
        updatedAt: String(r.updated_at),
      });
    }
    for (const r of data.course_progress ?? []) {
      const local = await db.getFirstAsync<{ completed_lessons: string; best_quiz_percent: number | null; completed_at: string | null; updated_at: string; last_lesson_id: string | null; dirty: number }>(
        'SELECT completed_lessons, best_quiz_percent, completed_at, updated_at, last_lesson_id, dirty FROM course_progress WHERE learner_id = ? AND course_id = ?',
        s(r.learner_id), s(r.course_id),
      );
      const remoteLessons = (r.completed_lessons as string[]) ?? [];
      const localLessons: string[] = local ? JSON.parse(local.completed_lessons) : [];
      const merged = Array.from(new Set([...localLessons, ...remoteLessons]));
      const remoteNewer = !local || String(r.updated_at) >= local.updated_at;
      const best = Math.max(local?.best_quiz_percent ?? -1, r.best_quiz_percent === null || r.best_quiz_percent === undefined ? -1 : n(r.best_quiz_percent));
      const completedCandidates = [local?.completed_at, s(r.completed_at)].filter((x): x is string => !!x).sort();
      const stillDirty = local ? (merged.length !== remoteLessons.length || (local.dirty === 1 && !remoteNewer) ? 1 : 0) : 0;
      await db.runAsync(
        `INSERT INTO course_progress (learner_id, course_id, completed_lessons, last_lesson_id, best_quiz_percent, completed_at, updated_at, dirty)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(learner_id, course_id) DO UPDATE SET completed_lessons = excluded.completed_lessons,
           last_lesson_id = excluded.last_lesson_id, best_quiz_percent = excluded.best_quiz_percent,
           completed_at = excluded.completed_at, updated_at = excluded.updated_at, dirty = excluded.dirty`,
        s(r.learner_id), s(r.course_id), JSON.stringify(merged),
        remoteNewer ? (s(r.last_lesson_id) ?? local?.last_lesson_id ?? null) : (local?.last_lesson_id ?? null),
        best < 0 ? null : best, completedCandidates[0] ?? null,
        remoteNewer ? String(r.updated_at) : (local?.updated_at ?? String(r.updated_at)), stillDirty,
      );
    }
    for (const r of data.quiz_attempts ?? []) {
      await db.runAsync(
        `INSERT OR IGNORE INTO quiz_attempts (id, learner_id, course_id, mode, title, score, max_score, percent, outcomes, duration_seconds, completed_at, dirty)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        s(r.id), s(r.learner_id), s(r.course_id), s(r.mode), s(r.title), n(r.score), n(r.max_score), n(r.percent),
        JSON.stringify(r.outcomes ?? []), n(r.duration_seconds), s(r.completed_at),
      );
    }
    for (const r of data.xp_events ?? []) {
      await db.runAsync(
        'INSERT OR IGNORE INTO xp_events (id, learner_id, amount, reason, ref_id, day, created_at, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
        s(r.id), s(r.learner_id), n(r.amount), s(r.reason), s(r.ref_id), s(r.day), s(r.created_at),
      );
    }
    for (const r of data.learner_badges ?? []) {
      await db.runAsync(
        'INSERT OR IGNORE INTO learner_badges (learner_id, badge_id, earned_at, dirty) VALUES (?, ?, ?, 0)',
        s(r.learner_id), s(r.badge_id), s(r.earned_at),
      );
    }
    const lww = async (table: string, cols: string[], r: Row) => {
      const local = await db.getFirstAsync<{ updated_at: string }>(`SELECT updated_at FROM ${table} WHERE id = ?`, s(r.id));
      if (local && local.updated_at >= String(r.updated_at)) return;
      const values = cols.map((c) => (r[c] === undefined ? null : (r[c] as string | number | null)));
      await db.runAsync(
        `INSERT INTO ${table} (${cols.join(', ')}, dirty) VALUES (${cols.map(() => '?').join(', ')}, 0)
         ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')}, dirty = 0`,
        ...values,
      );
    };
    for (const r of data.flashcard_decks ?? [])
      await lww('flashcard_decks', ['id', 'learner_id', 'title', 'subject_id', 'course_id', 'source', 'created_at', 'updated_at', 'deleted_at'], r);
    for (const r of data.flashcards ?? [])
      await lww(
        'flashcards',
        ['id', 'deck_id', 'learner_id', 'front', 'back', 'ease', 'interval_days', 'repetitions', 'lapses', 'review_count', 'due_at', 'created_at', 'updated_at', 'deleted_at'],
        r,
      );
    for (const r of data.revision_sheets ?? [])
      await lww('revision_sheets', ['id', 'learner_id', 'course_id', 'title', 'content', 'source', 'created_at', 'updated_at', 'deleted_at'], r);
    for (const r of data.learner_memory ?? [])
      await lww('learner_memory', ['id', 'learner_id', 'kind', 'content', 'source', 'created_at', 'updated_at', 'deleted_at'], r);
  });
}

/** Moves guest data to the account's own learner after sign-up/sign-in. */
export async function rekeyLearner(db: DB, fromId: string, toId: string): Promise<void> {
  if (fromId === toId) return;
  await db.withTransactionAsync(async () => {
    for (const table of ['course_progress', 'quiz_attempts', 'xp_events', 'learner_badges', 'flashcard_decks', 'flashcards', 'revision_sheets', 'learner_memory']) {
      await db.runAsync(`UPDATE OR IGNORE ${table} SET learner_id = ?, dirty = 1 WHERE learner_id = ?`, toId, fromId);
    }
    await db.runAsync('UPDATE daily_usage SET learner_id = ? WHERE learner_id = ?', toId, fromId);
    await db.runAsync("UPDATE courses SET owner_learner_id = ? WHERE owner_learner_id = ?", toId, fromId);
    await db.runAsync('DELETE FROM learners WHERE id = ?', fromId);
  });
}
