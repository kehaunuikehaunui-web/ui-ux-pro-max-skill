import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CourseSchema, SUBJECT_IDS } from '@shared/contracts';

import { gradeQuestion } from '@/domain/quiz';
import { frenchSpacing } from '@/lib/typography';

import { STARTER_COURSES, STARTER_SUBJECTS } from '../starter';
import { SEED_BEGIN, SEED_END, starterSeedSql } from '../starter/seed-sql';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/;

describe('starter content', () => {
  it('every course matches the shared contract', () => {
    for (const course of STARTER_COURSES) {
      const parsed = CourseSchema.safeParse(course);
      if (!parsed.success) throw new Error(`${course.title}: ${parsed.error.message}`);
    }
  });

  it('respects the database limits', () => {
    for (const c of STARTER_COURSES) {
      expect(c.title.length).toBeGreaterThanOrEqual(3);
      expect(c.title.length).toBeLessThanOrEqual(140);
      expect(c.summary.length).toBeLessThanOrEqual(600);
      expect(c.ageMax).toBeGreaterThanOrEqual(c.ageMin);
      expect(c.durationMinutes).toBeLessThanOrEqual(600);
      expect(['fr', 'en']).toContain(c.locale);
      for (const l of c.lessons) {
        expect(l.title.length).toBeLessThanOrEqual(160);
        expect(l.content.length).toBeLessThanOrEqual(60000);
      }
      for (const q of c.questions) expect(q.prompt.length).toBeLessThanOrEqual(2000);
    }
  });

  it('uses unique, valid UUIDs', () => {
    const ids = STARTER_COURSES.flatMap((c) => [c.id, ...c.lessons.map((l) => l.id), ...c.questions.map((q) => q.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(UUID);
  });

  it('links every question to a lesson of its own course, with enough practice per lesson', () => {
    for (const c of STARTER_COURSES) {
      const lessonIds = new Set(c.lessons.map((l) => l.id));
      for (const q of c.questions) expect(lessonIds.has(q.lessonId ?? '')).toBe(true);
      for (const l of c.lessons) expect(c.questions.filter((q) => q.lessonId === l.id).length).toBeGreaterThanOrEqual(1);
      expect(c.questions.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('accepts the expected answer of every question (answer keys are gradable)', () => {
    for (const c of STARTER_COURSES) {
      for (const q of c.questions) {
        const a = q.answer;
        const response =
          a.kind === 'single_choice' ? { kind: a.kind, index: a.index }
          : a.kind === 'multiple_choice' ? { kind: a.kind, indices: a.indices }
          : a.kind === 'true_false' ? { kind: a.kind, value: a.value }
          : a.kind === 'short_text' ? { kind: a.kind, text: a.accepted[0] }
          : { kind: a.kind, text: String(a.value) };
        expect({ id: q.id, correct: gradeQuestion(q, response as never).correct }).toEqual({ id: q.id, correct: true });
      }
    }
  });

  it('keeps ; : ! ? » on the line of their word outside code (no-break spaces)', () => {
    const texts = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];
    const loose = STARTER_COURSES.flatMap((c) =>
      texts(c)
        .map((s) => s.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, ''))
        .filter((s) => frenchSpacing(s) !== s)
        .map((s) => `${c.title}: ${s.slice(0, 60)}`),
    );
    expect(loose).toEqual([]);
  });

  it('covers every subject with the same metadata as the database seed', () => {
    expect(STARTER_SUBJECTS.map((s) => s.id)).toEqual([...SUBJECT_IDS]);
    const seed = readFileSync(join(__dirname, '../../../supabase/seed.sql'), 'utf8');
    for (const s of STARTER_SUBJECTS) {
      expect(seed).toContain(`('${s.id}', ${s.position}, '${s.icon}', '${s.tone}', '${s.nameFr}', '${s.nameEn}')`);
    }
    const covered = new Set(STARTER_COURSES.map((c) => c.subjectId));
    for (const id of SUBJECT_IDS) expect(covered.has(id)).toBe(true);
  });

  it('is published identically in supabase/seed.sql (run `npm run seed:generate` after editing)', () => {
    const seed = readFileSync(join(__dirname, '../../../supabase/seed.sql'), 'utf8');
    const start = seed.indexOf(SEED_BEGIN);
    const end = seed.indexOf(SEED_END);
    expect(start).toBeGreaterThan(-1);
    expect(seed.slice(start, end + SEED_END.length)).toBe(starterSeedSql(STARTER_COURSES));
  });
});
