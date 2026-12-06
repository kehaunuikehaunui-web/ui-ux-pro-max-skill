import { newCardState, reviewCard as srsReview, type SrsGrade } from '@/domain/srs';
import { newId } from '@/lib/ids';

import type { DB, Deck, Flashcard, Sheet } from './types';
import { nowIso } from './util';

type DeckRow = {
  id: string;
  learner_id: string;
  title: string;
  subject_id: string | null;
  course_id: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  card_count?: number;
  due_count?: number;
};
const mapDeck = (r: DeckRow): Deck => ({
  id: r.id,
  learnerId: r.learner_id,
  title: r.title,
  subjectId: r.subject_id,
  courseId: r.course_id,
  source: r.source as Deck['source'],
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  cardCount: r.card_count,
  dueCount: r.due_count,
});

type CardRow = {
  id: string;
  deck_id: string;
  learner_id: string;
  front: string;
  back: string;
  ease: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  due_at: string;
  created_at: string;
  updated_at: string;
};
const mapCard = (r: CardRow): Flashcard => ({
  id: r.id,
  deckId: r.deck_id,
  learnerId: r.learner_id,
  front: r.front,
  back: r.back,
  ease: r.ease,
  intervalDays: r.interval_days,
  repetitions: r.repetitions,
  lapses: r.lapses,
  dueAt: r.due_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function createDeck(
  db: DB,
  d: { learnerId: string; title: string; subjectId?: string | null; courseId?: string | null; source: Deck['source']; cards: Array<{ front: string; back: string }> },
): Promise<string> {
  const id = newId();
  const now = new Date();
  const iso = now.toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO flashcard_decks (id, learner_id, title, subject_id, course_id, source, created_at, updated_at, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)',
      id, d.learnerId, d.title.slice(0, 120), d.subjectId ?? null, d.courseId ?? null, d.source, iso, iso,
    );
    for (const c of d.cards) await insertCard(db, id, d.learnerId, c.front, c.back, now);
  });
  return id;
}

async function insertCard(db: DB, deckId: string, learnerId: string, front: string, back: string, now: Date) {
  const s = newCardState(now);
  const iso = now.toISOString();
  await db.runAsync(
    `INSERT INTO flashcards (id, deck_id, learner_id, front, back, ease, interval_days, repetitions, lapses, due_at, created_at, updated_at, dirty)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    newId(), deckId, learnerId, front.trim().slice(0, 500), back.trim().slice(0, 1000), s.ease, s.intervalDays, s.repetitions, s.lapses, s.dueAt, iso, iso,
  );
}

export async function addCard(db: DB, deckId: string, learnerId: string, front: string, back: string): Promise<void> {
  await insertCard(db, deckId, learnerId, front, back, new Date());
  await db.runAsync('UPDATE flashcard_decks SET updated_at = ?, dirty = 1 WHERE id = ?', nowIso(), deckId);
}

export async function listDecks(db: DB, learnerId: string): Promise<Deck[]> {
  const now = nowIso();
  const rows = await db.getAllAsync<DeckRow>(
    `SELECT d.*,
       (SELECT COUNT(*) FROM flashcards f WHERE f.deck_id = d.id AND f.deleted_at IS NULL) AS card_count,
       (SELECT COUNT(*) FROM flashcards f WHERE f.deck_id = d.id AND f.deleted_at IS NULL AND f.due_at <= ?) AS due_count
     FROM flashcard_decks d WHERE d.learner_id = ? AND d.deleted_at IS NULL ORDER BY d.updated_at DESC`,
    now, learnerId,
  );
  return rows.map(mapDeck);
}

export async function getDeck(db: DB, deckId: string): Promise<Deck | null> {
  const r = await db.getFirstAsync<DeckRow>('SELECT * FROM flashcard_decks WHERE id = ? AND deleted_at IS NULL', deckId);
  return r ? mapDeck(r) : null;
}

export async function listCards(db: DB, deckId: string): Promise<Flashcard[]> {
  const rows = await db.getAllAsync<CardRow>('SELECT * FROM flashcards WHERE deck_id = ? AND deleted_at IS NULL ORDER BY created_at', deckId);
  return rows.map(mapCard);
}

export async function listDueCards(db: DB, learnerId: string, opts: { deckId?: string; limit?: number } = {}): Promise<Flashcard[]> {
  const now = nowIso();
  const rows = opts.deckId
    ? await db.getAllAsync<CardRow>(
        'SELECT * FROM flashcards WHERE learner_id = ? AND deck_id = ? AND deleted_at IS NULL AND due_at <= ? ORDER BY due_at LIMIT ?',
        learnerId, opts.deckId, now, opts.limit ?? 50,
      )
    : await db.getAllAsync<CardRow>(
        `SELECT f.* FROM flashcards f JOIN flashcard_decks d ON d.id = f.deck_id AND d.deleted_at IS NULL
         WHERE f.learner_id = ? AND f.deleted_at IS NULL AND f.due_at <= ? ORDER BY f.due_at LIMIT ?`,
        learnerId, now, opts.limit ?? 50,
      );
  return rows.map(mapCard);
}

export async function countDueCards(db: DB, learnerId: string): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM flashcards f JOIN flashcard_decks d ON d.id = f.deck_id AND d.deleted_at IS NULL
     WHERE f.learner_id = ? AND f.deleted_at IS NULL AND f.due_at <= ?`,
    learnerId, nowIso(),
  );
  return r?.n ?? 0;
}

export async function reviewFlashcard(db: DB, card: Flashcard, grade: SrsGrade): Promise<Flashcard> {
  const now = new Date();
  const next = srsReview(card, grade, now);
  const updatedAt = now.toISOString();
  await db.runAsync(
    `UPDATE flashcards SET ease = ?, interval_days = ?, repetitions = ?, lapses = ?, due_at = ?, review_count = review_count + 1,
       updated_at = ?, dirty = 1 WHERE id = ?`,
    next.ease, next.intervalDays, next.repetitions, next.lapses, next.dueAt, updatedAt, card.id,
  );
  return { ...card, ...next, updatedAt };
}

export async function deleteDeck(db: DB, deckId: string): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE flashcards SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE deck_id = ? AND deleted_at IS NULL', now, now, deckId);
    await db.runAsync('UPDATE flashcard_decks SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', now, now, deckId);
  });
}

export async function deleteCard(db: DB, cardId: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE flashcards SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', now, now, cardId);
}

// ------------------------------------------------------------------ sheets
type SheetRow = { id: string; learner_id: string; course_id: string | null; title: string; content: string; source: string; created_at: string; updated_at: string };
const mapSheet = (r: SheetRow): Sheet => ({
  id: r.id,
  learnerId: r.learner_id,
  courseId: r.course_id,
  title: r.title,
  content: r.content,
  source: r.source as Sheet['source'],
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function saveSheet(db: DB, s: { learnerId: string; courseId?: string | null; title: string; content: string; source: Sheet['source'] }): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO revision_sheets (id, learner_id, course_id, title, content, source, created_at, updated_at, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)',
    id, s.learnerId, s.courseId ?? null, s.title.slice(0, 160), s.content.slice(0, 40000), s.source, now, now,
  );
  return id;
}

export async function listSheets(db: DB, learnerId: string): Promise<Sheet[]> {
  const rows = await db.getAllAsync<SheetRow>('SELECT * FROM revision_sheets WHERE learner_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC', learnerId);
  return rows.map(mapSheet);
}

export async function getSheet(db: DB, id: string): Promise<Sheet | null> {
  const r = await db.getFirstAsync<SheetRow>('SELECT * FROM revision_sheets WHERE id = ? AND deleted_at IS NULL', id);
  return r ? mapSheet(r) : null;
}

export async function deleteSheet(db: DB, id: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE revision_sheets SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', now, now, id);
}
