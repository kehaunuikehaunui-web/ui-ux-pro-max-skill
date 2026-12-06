import { getDb, getMeta, setMeta } from '@/db/client';
import { listDirtyLearners, listLearners, markLearnerClean } from '@/db/people';
import { applyPull, collectDirty, markClean, payloadSize, type PullPayload } from '@/db/sync';
import { isOnline } from '@/lib/network';
import { queryClient } from '@/lib/query';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

/** Rows committed while a pull runs can carry an earlier timestamp: re-read a margin. */
const PULL_OVERLAP_MS = 5 * 60_000;

export type SyncResult = { status: 'ok' | 'skipped' | 'error'; pushed: number; rejected: number; error?: unknown };

let running: Promise<SyncResult> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

export function onSyncFinished(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Pushes local changes then pulls server changes. Safe to call often (single flight). */
export function syncNow(): Promise<SyncResult> {
  if (!running) {
    running = runSync().finally(() => {
      running = null;
      listeners.forEach((l) => l());
    });
  }
  return running;
}

/** Debounced sync after local writes. */
export function scheduleSync(delayMs = 4000): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, delayMs);
}

async function runSync(): Promise<SyncResult> {
  const userId = useSession.getState().userId;
  if (!supabase || !userId) return { status: 'skipped', pushed: 0, rejected: 0 };
  if (!(await isOnline())) return { status: 'skipped', pushed: 0, rejected: 0 };
  const db = getDb();
  try {
    // 1. Profile edits (onboarding, settings) of the account's learners.
    for (const learner of await listDirtyLearners(db, userId)) {
      const { error } = await supabase
        .from('learners')
        .update({
          display_name: learner.displayName,
          birth_year: learner.birthYear,
          level: learner.level,
          goals: learner.goals,
          subjects: learner.subjects,
          daily_goal_xp: learner.dailyGoalXp,
          avatar_tone: learner.avatarTone,
          memory_enabled: learner.memoryEnabled,
          onboarded: learner.onboarded,
        })
        .eq('id', learner.id);
      if (error) throw error;
      await markLearnerClean(db, learner.id, learner.updatedAt);
    }

    // 2. Learning data (progress, attempts, XP, badges, cards, sheets, memory).
    const learnerIds = (await listLearners(db, userId)).map((l) => l.id);
    let pushed = 0;
    let rejected = 0;
    for (let round = 0; round < 10; round++) {
      const payload = await collectDirty(db, learnerIds);
      const size = payloadSize(payload);
      if (size === 0) break;
      const { data, error } = await supabase.rpc('sync_push', { p_changes: payload as never });
      if (error) throw error;
      const result = data as { applied: number; rejected: Array<{ table: string; key: string; error: string }> };
      if (result.rejected.length) console.warn('[sync] rows rejected by the server', result.rejected);
      // Rejections are deterministic (constraints, ownership): retrying would loop forever.
      await markClean(db, payload);
      pushed += size;
      rejected += result.rejected.length;
      if (size < 500) break;
    }

    // 3. Everything changed on the server (other devices, parent's settings…).
    const cursorKey = `sync_cursor:${userId}`;
    const since = await getMeta(db, cursorKey);
    const { data: pulled, error: pullError } = await supabase.rpc('sync_pull', { p_since: since ?? undefined });
    if (pullError) throw pullError;
    const pull = pulled as unknown as PullPayload;
    await applyPull(db, pull);
    const next = new Date(new Date(pull.server_time).getTime() - PULL_OVERLAP_MS).toISOString();
    await setMeta(db, cursorKey, next);
    await setMeta(db, `last_sync:${userId}`, new Date().toISOString());

    void queryClient.invalidateQueries();
    return { status: 'ok', pushed, rejected };
  } catch (error) {
    console.warn('[sync] failed', error);
    return { status: 'error', pushed: 0, rejected: 0, error };
  }
}

export async function syncInfo(userId: string): Promise<{ lastSync: string | null; pending: number }> {
  const db = getDb();
  const lastSync = await getMeta(db, `last_sync:${userId}`);
  const learnerIds = (await listLearners(db, userId)).map((l) => l.id);
  const pending = payloadSize(await collectDirty(db, learnerIds, 1000)) + (await listDirtyLearners(db, userId)).length;
  return { lastSync, pending };
}

/** Forget the account's sync cursor (after sign-out) so a new sign-in pulls everything. */
export async function resetSyncCursor(userId: string): Promise<void> {
  await setMeta(getDb(), `sync_cursor:${userId}`, null);
}
