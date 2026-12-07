import { CourseSchema, type Course } from '@shared/contracts';

import { getDb } from '@/db/client';
import { listStaleDownloads, pruneCatalogue, saveCourse, upsertCatalogue, upsertSubjects } from '@/db/content';
import type { CourseSummary, Subject } from '@/db/types';
import { isOnline } from '@/lib/network';
import { queryClient } from '@/lib/query';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

import { AppError } from './errors';

const SUMMARY_COLUMNS =
  'id, subject_id, title, summary, level, age_min, age_max, locale, duration_minutes, source, tags, owner_learner_id, version, updated_at, lessons(count), questions(count)';

type SummaryRow = {
  id: string;
  subject_id: string;
  title: string;
  summary: string;
  level: string;
  age_min: number;
  age_max: number;
  locale: string;
  duration_minutes: number;
  source: string;
  tags: string[];
  owner_learner_id: string | null;
  version: number;
  updated_at: string;
  lessons: { count: number }[];
  questions: { count: number }[];
};

/**
 * Refreshes subjects and the list of published courses (official + the
 * account's own AI courses). Content itself is downloaded on demand.
 * Returns false when offline or without backend (local catalogue is used).
 */
export async function refreshCatalogue(): Promise<boolean> {
  if (!supabase || !(await isOnline())) return false;
  const db = getDb();
  const { data: subjects, error: subjectsError } = await supabase.from('subjects').select('*').order('position');
  if (subjectsError) throw subjectsError;
  await upsertSubjects(
    db,
    subjects.map((s) => ({ id: s.id, position: s.position, icon: s.icon, tone: s.tone as Subject['tone'], nameFr: s.name_fr, nameEn: s.name_en })),
  );

  const userId = useSession.getState().userId;
  let query = supabase.from('courses').select(SUMMARY_COLUMNS).eq('status', 'published').limit(1000);
  // Staff can read every course through RLS: keep the catalogue to official + own.
  query = userId ? query.or(`source.eq.official,owner_id.eq.${userId}`) : query.eq('source', 'official');
  const { data, error } = await query;
  if (error) throw error;
  const rows = data as unknown as SummaryRow[];
  const summaries: Omit<CourseSummary, 'downloaded' | 'bundled'>[] = rows.map((r) => ({
    id: r.id,
    subjectId: r.subject_id as CourseSummary['subjectId'],
    title: r.title,
    summary: r.summary,
    level: r.level as CourseSummary['level'],
    ageMin: r.age_min,
    ageMax: r.age_max,
    locale: r.locale,
    durationMinutes: r.duration_minutes,
    source: r.source as CourseSummary['source'],
    tags: r.tags,
    ownerLearnerId: r.owner_learner_id,
    version: r.version,
    updatedAt: r.updated_at,
    lessonCount: r.lessons?.[0]?.count ?? 0,
    questionCount: r.questions?.[0]?.count ?? 0,
  }));
  await upsertCatalogue(db, summaries);
  await pruneCatalogue(db, summaries.filter((s) => s.source === 'official').map((s) => s.id));
  void queryClient.invalidateQueries({ queryKey: ['courses'] });
  // An open course screen (deep link, or opened before this sync) picks up a course just published or edited.
  void queryClient.invalidateQueries({ queryKey: ['course'] });
  void queryClient.invalidateQueries({ queryKey: ['subjects'] });
  return true;
}

/** Downloads a course (lessons + questions) for offline use. */
export async function downloadCourse(courseId: string): Promise<Course> {
  if (!supabase) throw new AppError('backend_not_configured');
  if (!(await isOnline())) throw new AppError('network');
  const { data, error } = await supabase
    .from('courses')
    .select('*, lessons(*), questions(*)')
    .eq('id', courseId)
    .single();
  if (error) throw error.code === 'PGRST116' ? new AppError('not_found') : error;
  const row = data as unknown as Record<string, unknown> & {
    lessons: Record<string, unknown>[];
    questions: Record<string, unknown>[];
  };
  const parsed = CourseSchema.safeParse({
    id: row.id,
    subjectId: row.subject_id,
    title: row.title,
    summary: row.summary,
    level: row.level,
    ageMin: row.age_min,
    ageMax: row.age_max,
    locale: row.locale,
    durationMinutes: row.duration_minutes,
    source: row.source,
    tags: row.tags,
    ownerLearnerId: row.owner_learner_id ?? null,
    updatedAt: row.updated_at,
    lessons: [...row.lessons]
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((l) => ({
        id: l.id,
        position: l.position,
        title: l.title,
        content: l.content,
        keyPoints: l.key_points ?? [],
        durationMinutes: l.duration_minutes,
      })),
    questions: [...row.questions]
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((q) => ({
        id: q.id,
        lessonId: q.lesson_id ?? null,
        position: q.position,
        type: q.type,
        prompt: q.prompt,
        choices: q.choices ?? [],
        answer: q.answer,
        explanation: q.explanation ?? '',
        difficulty: q.difficulty,
      })),
  });
  if (!parsed.success) throw new AppError('invalid_course', parsed.error.message);
  await saveCourse(getDb(), parsed.data, { version: Number(row.version ?? 1) });
  void queryClient.invalidateQueries({ queryKey: ['courses'] });
  void queryClient.invalidateQueries({ queryKey: ['course', courseId] });
  return parsed.data;
}

/** Re-downloads offline courses that changed on the server (best effort). */
export async function refreshStaleDownloads(): Promise<number> {
  if (!supabase || !(await isOnline())) return 0;
  let updated = 0;
  for (const id of await listStaleDownloads(getDb())) {
    try {
      await downloadCourse(id);
      updated += 1;
    } catch (error) {
      console.warn('[catalogue] refresh failed', id, error);
    }
  }
  return updated;
}
