import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';

export const DB_NAME = 'khn-learn.db';

/**
 * Local (offline) database. Append-only list of migrations: never edit a
 * shipped entry, add a new one. `dirty = 1` marks rows to push to the server.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS learners (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    display_name TEXT NOT NULL,
    birth_year INTEGER NOT NULL,
    level TEXT NOT NULL,
    goals TEXT NOT NULL DEFAULT '[]',
    subjects TEXT NOT NULL DEFAULT '[]',
    daily_goal_xp INTEGER NOT NULL DEFAULT 40,
    avatar_tone TEXT NOT NULL DEFAULT 'indigo',
    memory_enabled INTEGER NOT NULL DEFAULT 1,
    onboarded INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    dirty INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS parental_controls (
    learner_id TEXT PRIMARY KEY NOT NULL,
    ai_enabled INTEGER NOT NULL DEFAULT 1,
    allowed_assistants TEXT NOT NULL DEFAULT '[]',
    daily_ai_messages INTEGER NOT NULL DEFAULT 30,
    course_generation_enabled INTEGER NOT NULL DEFAULT 0,
    image_upload_enabled INTEGER NOT NULL DEFAULT 0,
    daily_minutes_limit INTEGER,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    icon TEXT NOT NULL,
    tone TEXT NOT NULL,
    name_fr TEXT NOT NULL,
    name_en TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY NOT NULL,
    subject_id TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL,
    age_min INTEGER NOT NULL,
    age_max INTEGER NOT NULL,
    locale TEXT NOT NULL DEFAULT 'fr',
    duration_minutes INTEGER NOT NULL DEFAULT 20,
    source TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    owner_learner_id TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    lesson_count INTEGER NOT NULL DEFAULT 0,
    question_count INTEGER NOT NULL DEFAULT 0,
    downloaded INTEGER NOT NULL DEFAULT 0,
    bundled INTEGER NOT NULL DEFAULT 0,
    downloaded_at TEXT,
    content_updated_at TEXT
  );
  CREATE INDEX IF NOT EXISTS courses_subject ON courses (subject_id);
  CREATE TABLE IF NOT EXISTS lessons (
    id TEXT PRIMARY KEY NOT NULL,
    course_id TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    key_points TEXT NOT NULL DEFAULT '[]',
    duration_minutes INTEGER NOT NULL DEFAULT 5
  );
  CREATE INDEX IF NOT EXISTS lessons_course ON lessons (course_id, position);
  CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY NOT NULL,
    course_id TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    lesson_id TEXT,
    position INTEGER NOT NULL,
    type TEXT NOT NULL,
    prompt TEXT NOT NULL,
    choices TEXT NOT NULL DEFAULT '[]',
    answer TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    difficulty INTEGER NOT NULL DEFAULT 2
  );
  CREATE INDEX IF NOT EXISTS questions_course ON questions (course_id, position);
  CREATE TABLE IF NOT EXISTS course_progress (
    learner_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    completed_lessons TEXT NOT NULL DEFAULT '[]',
    last_lesson_id TEXT,
    best_quiz_percent INTEGER,
    completed_at TEXT,
    updated_at TEXT NOT NULL,
    dirty INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (learner_id, course_id)
  );
  CREATE TABLE IF NOT EXISTS quiz_attempts (
    id TEXT PRIMARY KEY NOT NULL,
    learner_id TEXT NOT NULL,
    course_id TEXT,
    mode TEXT NOT NULL,
    title TEXT,
    score REAL NOT NULL,
    max_score REAL NOT NULL,
    percent INTEGER NOT NULL,
    outcomes TEXT NOT NULL DEFAULT '[]',
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT NOT NULL,
    dirty INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS quiz_attempts_learner ON quiz_attempts (learner_id, completed_at);
  CREATE TABLE IF NOT EXISTS xp_events (
    id TEXT PRIMARY KEY NOT NULL,
    learner_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref_id TEXT,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL,
    dirty INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS xp_events_learner_day ON xp_events (learner_id, day);
  CREATE TABLE IF NOT EXISTS learner_badges (
    learner_id TEXT NOT NULL,
    badge_id TEXT NOT NULL,
    earned_at TEXT NOT NULL,
    dirty INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (learner_id, badge_id)
  );
  CREATE TABLE IF NOT EXISTS flashcard_decks (
    id TEXT PRIMARY KEY NOT NULL,
    learner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    subject_id TEXT,
    course_id TEXT,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    dirty INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS flashcards (
    id TEXT PRIMARY KEY NOT NULL,
    deck_id TEXT NOT NULL,
    learner_id TEXT NOT NULL,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    ease REAL NOT NULL DEFAULT 2.5,
    interval_days INTEGER NOT NULL DEFAULT 0,
    repetitions INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    review_count INTEGER NOT NULL DEFAULT 0,
    due_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    dirty INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS flashcards_due ON flashcards (learner_id, due_at);
  CREATE INDEX IF NOT EXISTS flashcards_deck ON flashcards (deck_id);
  CREATE TABLE IF NOT EXISTS revision_sheets (
    id TEXT PRIMARY KEY NOT NULL,
    learner_id TEXT NOT NULL,
    course_id TEXT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    dirty INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS learner_memory (
    id TEXT PRIMARY KEY NOT NULL,
    learner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    dirty INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS daily_usage (
    learner_id TEXT NOT NULL,
    day TEXT NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (learner_id, day)
  );
  `,
];

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  if (Platform.OS !== 'web') {
    await db.execAsync('PRAGMA journal_mode = WAL');
  }
  await db.execAsync('PRAGMA foreign_keys = ON');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
