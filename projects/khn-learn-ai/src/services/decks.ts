import { getDb } from '@/db/client';
import { addCard, createDeck, listDecks } from '@/db/revision';
import type { Learner } from '@/db/types';
import { invalidateLearning } from '@/lib/query';

import { scheduleSync } from './sync';

/** The learner's personal deck (created on first manual card). */
export async function ensurePersonalDeck(learner: Learner, title: string): Promise<string> {
  const db = getDb();
  const existing = (await listDecks(db, learner.id)).find((d) => d.source === 'user');
  if (existing) return existing.id;
  const id = await createDeck(db, { learnerId: learner.id, title, source: 'user', cards: [] });
  invalidateLearning(learner.id);
  return id;
}

export async function addManualCard(learner: Learner, deckId: string, front: string, back: string): Promise<void> {
  await addCard(getDb(), deckId, learner.id, front, back);
  invalidateLearning(learner.id);
  scheduleSync();
}
