/**
 * Store implementation on Supabase with the server key (secret key or legacy
 * service_role key). RLS is bypassed here, so every method is narrow and the
 * handler checks ownership itself (learner.owner_id === authenticated user)
 * before any read or write.
 */
import { createClient } from '@supabase/supabase-js';
import type { AssistantId, Course } from '@shared/contracts.ts';
import type { Database } from '@shared/database.types.ts';

import type { AssistantConfig, AttachmentMeta, Effort, HistoryMessage, MemoryKind, ProfileInfo, Store, UsageRow } from './types.ts';

function dbError(context: string, error: { message: string; code?: string }): Error {
  return new Error(`db ${context}: ${error.code ?? ''} ${error.message}`.trim());
}

const now = () => new Date().toISOString();

export function createSupabaseStore(url: string, serverKey: string): Store {
  const db = createClient<Database>(url, serverKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  return {
    async getUser(token) {
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) return null;
      return { id: data.user.id };
    },

    async getProfile(userId) {
      const { data, error } = await db.from('profiles').select('id, role, locale').eq('id', userId).maybeSingle();
      if (error) throw dbError('profiles', error);
      if (!data) return null;
      return { id: data.id, role: data.role as ProfileInfo['role'], locale: data.locale === 'en' ? 'en' : 'fr' };
    },

    async getLearner(learnerId) {
      const { data, error } = await db
        .from('learners')
        .select('id, owner_id, kind, birth_year, level, memory_enabled, deleted_at')
        .eq('id', learnerId)
        .maybeSingle();
      if (error) throw dbError('learners', error);
      if (!data) return null;
      return {
        id: data.id,
        ownerId: data.owner_id,
        kind: data.kind === 'child' ? 'child' : 'self',
        birthYear: data.birth_year,
        level: data.level as Course['level'],
        memoryEnabled: data.memory_enabled,
        deleted: data.deleted_at !== null,
      };
    },

    async getControls(learnerId) {
      const { data, error } = await db
        .from('parental_controls')
        .select('ai_enabled, allowed_assistants, daily_ai_messages, course_generation_enabled, image_upload_enabled')
        .eq('learner_id', learnerId)
        .maybeSingle();
      if (error) throw dbError('parental_controls', error);
      if (!data) return null;
      return {
        aiEnabled: data.ai_enabled,
        allowedAssistants: data.allowed_assistants,
        dailyAiMessages: data.daily_ai_messages,
        courseGenerationEnabled: data.course_generation_enabled,
        imageUploadEnabled: data.image_upload_enabled,
      };
    },

    async getAssistantConfig(id) {
      const { data, error } = await db.from('assistants_config').select('id, enabled, model, effort, daily_limit').eq('id', id).maybeSingle();
      if (error) throw dbError('assistants_config', error);
      if (!data) return null;
      const config: AssistantConfig = {
        id: data.id as AssistantId,
        enabled: data.enabled,
        model: data.model,
        effort: data.effort as Effort,
        dailyLimit: data.daily_limit,
      };
      return config;
    },

    async listUsageSince(ownerId, sinceIso) {
      const { data, error } = await db
        .from('ai_usage')
        .select('action, learner_id, assistant_id, status, input_tokens, output_tokens')
        .eq('owner_id', ownerId)
        .gte('created_at', sinceIso)
        .limit(10_000);
      if (error) throw dbError('ai_usage', error);
      return data.map((r) => ({
        action: r.action,
        learnerId: r.learner_id,
        assistantId: r.assistant_id,
        status: r.status as UsageRow['status'],
        inputTokens: r.input_tokens,
        outputTokens: r.output_tokens,
      }));
    },

    async logUsage(row) {
      const { error } = await db.from('ai_usage').insert({
        owner_id: row.ownerId,
        learner_id: row.learnerId,
        action: row.action,
        assistant_id: row.assistantId,
        model: row.model,
        input_tokens: row.inputTokens,
        output_tokens: row.outputTokens,
        status: row.status,
      });
      if (error) throw dbError('ai_usage insert', error);
    },

    async logModeration(row) {
      const { error } = await db.from('moderation_events').insert({
        owner_id: row.ownerId,
        learner_id: row.learnerId,
        stage: row.stage,
        category: row.category,
        action: row.action,
        excerpt: row.excerpt,
      });
      if (error) throw dbError('moderation_events insert', error);
    },

    async listMemory(learnerId, limit) {
      const { data, error } = await db
        .from('learner_memory')
        .select('id, kind, content')
        .eq('learner_id', learnerId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(limit);
      if (error) throw dbError('learner_memory', error);
      return data.map((m) => ({ id: m.id, kind: m.kind as MemoryKind, content: m.content }));
    },

    async countMemory(learnerId) {
      const { count, error } = await db
        .from('learner_memory')
        .select('id', { count: 'exact', head: true })
        .eq('learner_id', learnerId)
        .is('deleted_at', null);
      if (error) throw dbError('learner_memory count', error);
      return count ?? 0;
    },

    async insertMemory(learnerId, items) {
      if (items.length === 0) return;
      const ts = now();
      const { error } = await db.from('learner_memory').insert(
        items.map((i) => ({
          id: crypto.randomUUID(),
          learner_id: learnerId,
          kind: i.kind,
          content: i.content,
          source: 'ai',
          created_at: ts,
          updated_at: ts,
        })),
      );
      if (error) throw dbError('learner_memory insert', error);
    },

    async getConversation(id) {
      const { data, error } = await db.from('conversations').select('id, learner_id, assistant_id, title').eq('id', id).maybeSingle();
      if (error) throw dbError('conversations', error);
      return data ? { id: data.id, learnerId: data.learner_id, assistantId: data.assistant_id, title: data.title } : null;
    },

    async createConversation(input) {
      const { data, error } = await db
        .from('conversations')
        .insert({ learner_id: input.learnerId, assistant_id: input.assistantId, title: input.title })
        .select('id, learner_id, assistant_id, title')
        .single();
      if (error) throw dbError('conversations insert', error);
      return { id: data.id, learnerId: data.learner_id, assistantId: data.assistant_id, title: data.title };
    },

    async touchConversation(id) {
      const { error } = await db.from('conversations').update({ updated_at: now() }).eq('id', id);
      if (error) throw dbError('conversations update', error);
    },

    async listMessages(conversationId, limit) {
      const { data, error } = await db
        .from('messages')
        .select('role, content, attachments, created_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw dbError('messages', error);
      return data.reverse().map(
        (m): HistoryMessage => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
          attachments: Array.isArray(m.attachments) ? (m.attachments as unknown as AttachmentMeta[]) : [],
        }),
      );
    },

    async insertMessage(input) {
      const { data, error } = await db
        .from('messages')
        .insert({
          conversation_id: input.conversationId,
          role: input.role,
          content: input.content,
          attachments: input.attachments,
          moderated: input.moderated,
          model: input.model,
        })
        .select('id')
        .single();
      if (error) throw dbError('messages insert', error);
      return data.id;
    },

    async insertCourse(course: Course, owner) {
      const { error: courseError } = await db.from('courses').insert({
        id: course.id,
        subject_id: course.subjectId,
        title: course.title,
        summary: course.summary,
        level: course.level,
        age_min: course.ageMin,
        age_max: course.ageMax,
        locale: owner.locale,
        duration_minutes: course.durationMinutes,
        source: 'ai',
        // Private to its owner through RLS (source 'ai' + owner_id); "published" = ready to study.
        status: 'published',
        tags: course.tags,
        owner_id: owner.ownerId,
        owner_learner_id: owner.ownerLearnerId,
      });
      if (courseError) throw dbError('courses insert', courseError);
      try {
        const { error: lessonsError } = await db.from('lessons').insert(
          course.lessons.map((l) => ({
            id: l.id,
            course_id: course.id,
            position: l.position,
            title: l.title,
            content: l.content,
            key_points: l.keyPoints,
            duration_minutes: l.durationMinutes,
          })),
        );
        if (lessonsError) throw dbError('lessons insert', lessonsError);
        if (course.questions.length > 0) {
          const { error: questionsError } = await db.from('questions').insert(
            course.questions.map((q) => ({
              id: q.id,
              course_id: course.id,
              lesson_id: q.lessonId ?? null,
              position: q.position,
              type: q.type,
              prompt: q.prompt,
              choices: q.choices,
              answer: q.answer,
              explanation: q.explanation,
              difficulty: q.difficulty,
            })),
          );
          if (questionsError) throw dbError('questions insert', questionsError);
        }
      } catch (error) {
        // No multi-statement transaction over PostgREST: remove the partial course (cascades).
        await db.from('courses').delete().eq('id', course.id);
        throw error;
      }
    },
  };
}
