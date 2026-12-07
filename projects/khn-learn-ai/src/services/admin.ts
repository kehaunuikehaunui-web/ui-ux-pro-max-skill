/**
 * Admin console data access. Every call runs with the signed-in user's session:
 * the database decides (admin-only RPCs raise `forbidden`, RLS hides rows from
 * staff who may not touch them), so these functions also check that a write
 * actually changed a row instead of trusting a silent no-op.
 */
import type { AssistantId } from '@shared/contracts';

import type { DailyUsageRow, Effort, Role } from '@/domain/admin';
import { requireSupabase } from '@/lib/supabase';

import { AppError } from './errors';

export type AdminStats = {
  users: number;
  new_users_7d: number;
  child_profiles: number;
  active_learners_7d: number;
  courses_published: number;
  courses_draft: number;
  courses_ai: number;
  quiz_attempts_7d: number;
  ai_requests_7d: number;
  ai_tokens_7d: number;
  moderation_7d: number;
  open_reports: number;
};

export type AssistantUsage = { assistantId: string; requests: number; tokens: number; blocked: number; errors: number };
export type AdminUser = { id: string; email: string; displayName: string; role: Role; createdAt: string; lastSignInAt: string | null; learners: number };
export type CourseStatus = 'draft' | 'published' | 'archived';
export type AdminCourse = { id: string; title: string; subjectId: string; level: string; status: CourseStatus; version: number; updatedAt: string; publishedAt: string | null };
export type ReportStatus = 'open' | 'reviewed' | 'dismissed';
export type ReportTargetType = 'course' | 'lesson' | 'question' | 'message';
export type AdminReport = {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: 'incorrect' | 'inappropriate' | 'harmful' | 'other';
  details: string;
  status: ReportStatus;
  createdAt: string;
  /** Present when the reported course is visible to staff (official, or private and reported). */
  course: { id: string; title: string; source: 'official' | 'ai' | 'user'; status: CourseStatus } | null;
};
export type AssistantConfig = { id: AssistantId; enabled: boolean; model: string; effort: Effort; dailyLimit: number; updatedAt: string };
export type AdminSubject = { id: string; position: number; icon: string; tone: string; nameFr: string; nameEn: string };
export type AuditEntry = { id: number; action: string; target: string; details: Record<string, unknown>; createdAt: string };

/** RLS turns a forbidden UPDATE into "0 rows": surface it as an error. */
function expectRow(data: unknown[] | null): void {
  if (!data || data.length === 0) throw new AppError('forbidden');
}

// ---------------------------------------------------------------- overview
export async function fetchAdminStats(): Promise<AdminStats> {
  const { data, error } = await requireSupabase().rpc('admin_stats');
  if (error) throw error;
  return data as unknown as AdminStats;
}

export async function fetchDailyUsage(days = 7): Promise<DailyUsageRow[]> {
  const { data, error } = await requireSupabase().rpc('admin_ai_usage', { p_days: days });
  if (error) throw error;
  return data ?? [];
}

export async function fetchUsageByAssistant(days = 7): Promise<AssistantUsage[]> {
  const { data, error } = await requireSupabase().rpc('admin_ai_usage_by_assistant', { p_days: days });
  if (error) throw error;
  return (data ?? []).map((r) => ({ assistantId: r.assistant_id, requests: Number(r.requests), tokens: Number(r.tokens), blocked: Number(r.blocked), errors: Number(r.errors) }));
}

export async function fetchAuditLog(limit = 20): Promise<AuditEntry[]> {
  const { data, error } = await requireSupabase()
    .from('admin_audit_log')
    .select('id, action, target, details, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id, action: r.action, target: r.target, details: (r.details ?? {}) as Record<string, unknown>, createdAt: r.created_at }));
}

// ---------------------------------------------------------------- users (admins)
export const USERS_PAGE = 30;

export async function listUsers(search: string, offset = 0): Promise<AdminUser[]> {
  const { data, error } = await requireSupabase().rpc('admin_list_users', {
    p_search: search.trim() || undefined,
    p_limit: USERS_PAGE,
    p_offset: offset,
  });
  if (error) throw error;
  return (data ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role as Role,
    createdAt: u.created_at,
    lastSignInAt: u.last_sign_in_at,
    learners: Number(u.learners),
  }));
}

export async function setUserRole(userId: string, role: Role): Promise<void> {
  const { error } = await requireSupabase().rpc('admin_set_role', { p_user: userId, p_role: role });
  if (error) throw error;
}

// ---------------------------------------------------------------- official courses (staff)
export async function listOfficialCourses(status: CourseStatus): Promise<AdminCourse[]> {
  const { data, error } = await requireSupabase()
    .from('courses')
    .select('id, title, subject_id, level, status, version, updated_at, published_at')
    .eq('source', 'official')
    .eq('status', status)
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    subjectId: c.subject_id,
    level: c.level,
    status: c.status as CourseStatus,
    version: c.version,
    updatedAt: c.updated_at,
    publishedAt: c.published_at,
  }));
}

/** Publication workflow; the database logs the change and stamps the publication date. */
export async function setCourseStatus(courseId: string, status: CourseStatus): Promise<void> {
  const { data, error } = await requireSupabase().from('courses').update({ status }).eq('id', courseId).select('id');
  if (error) throw error;
  expectRow(data);
}

// ---------------------------------------------------------------- reports (staff)
export async function listReports(status: ReportStatus): Promise<AdminReport[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('content_reports')
    .select('id, target_type, target_id, reason, details, status, created_at')
    .eq('status', status)
    .order('created_at', { ascending: status === 'open' })
    .limit(100);
  if (error) throw error;
  const rows = data ?? [];
  const courseIds = [...new Set(rows.filter((r) => r.target_type === 'course').map((r) => r.target_id))];
  const courses = new Map<string, AdminReport['course']>();
  if (courseIds.length > 0) {
    const { data: found, error: courseError } = await client.from('courses').select('id, title, source, status').in('id', courseIds);
    if (courseError) throw courseError;
    for (const c of found ?? []) {
      courses.set(c.id, { id: c.id, title: c.title, source: c.source as 'official' | 'ai' | 'user', status: c.status as CourseStatus });
    }
  }
  return rows.map((r) => ({
    id: r.id,
    targetType: r.target_type as ReportTargetType,
    targetId: r.target_id,
    reason: r.reason as AdminReport['reason'],
    details: r.details,
    status: r.status as ReportStatus,
    createdAt: r.created_at,
    course: r.target_type === 'course' ? (courses.get(r.target_id) ?? null) : null,
  }));
}

/** Who resolved it and when is stamped by the database. */
export async function setReportStatus(reportId: string, status: ReportStatus): Promise<void> {
  const { data, error } = await requireSupabase().from('content_reports').update({ status }).eq('id', reportId).select('id');
  if (error) throw error;
  expectRow(data);
}

// ---------------------------------------------------------------- assistants (admins)
export async function listAssistantConfigs(): Promise<AssistantConfig[]> {
  const { data, error } = await requireSupabase().from('assistants_config').select('id, enabled, model, effort, daily_limit, updated_at').order('id');
  if (error) throw error;
  return (data ?? []).map((a) => ({
    id: a.id as AssistantId,
    enabled: a.enabled,
    model: a.model,
    effort: a.effort as Effort,
    dailyLimit: a.daily_limit,
    updatedAt: a.updated_at,
  }));
}

export async function updateAssistantConfig(id: AssistantId, patch: { enabled?: boolean; model?: string; effort?: Effort; dailyLimit?: number }): Promise<void> {
  const update: { enabled?: boolean; model?: string; effort?: Effort; daily_limit?: number } = {};
  if (patch.enabled !== undefined) update.enabled = patch.enabled;
  if (patch.model !== undefined) update.model = patch.model;
  if (patch.effort !== undefined) update.effort = patch.effort;
  if (patch.dailyLimit !== undefined) update.daily_limit = patch.dailyLimit;
  const { data, error } = await requireSupabase().from('assistants_config').update(update).eq('id', id).select('id');
  if (error) throw error;
  expectRow(data);
}

// ---------------------------------------------------------------- subjects (admins)
export async function listSubjects(): Promise<AdminSubject[]> {
  const { data, error } = await requireSupabase().from('subjects').select('id, position, icon, tone, name_fr, name_en').order('position');
  if (error) throw error;
  return (data ?? []).map((s) => ({ id: s.id, position: s.position, icon: s.icon, tone: s.tone, nameFr: s.name_fr, nameEn: s.name_en }));
}

export async function updateSubject(id: string, patch: { nameFr?: string; nameEn?: string; position?: number }): Promise<void> {
  const update: { name_fr?: string; name_en?: string; position?: number } = {};
  if (patch.nameFr !== undefined) update.name_fr = patch.nameFr.trim();
  if (patch.nameEn !== undefined) update.name_en = patch.nameEn.trim();
  if (patch.position !== undefined) update.position = patch.position;
  const { data, error } = await requireSupabase().from('subjects').update(update).eq('id', id).select('id');
  if (error) throw error;
  expectRow(data);
}
