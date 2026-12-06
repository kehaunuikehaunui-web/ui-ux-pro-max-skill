import type { AssistantId, SchoolLevel } from '@shared/contracts';

import { getDb } from '@/db/client';
import { purgeLearnerData, upsertControls } from '@/db/people';
import type { ParentalControls } from '@/db/types';
import { newId } from '@/lib/ids';
import { queryClient } from '@/lib/query';
import { requireSupabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

import { AppError } from './errors';
import { syncNow } from './sync';

/** Child profiles live on the server (the parent's account); creation needs a connection. */
export async function createChildProfile(input: { displayName: string; birthYear: number; level: SchoolLevel }): Promise<string> {
  const client = requireSupabase();
  const ownerId = useSession.getState().userId;
  if (!ownerId) throw new AppError('account_required');
  const id = newId();
  const { error } = await client.from('learners').insert({
    id,
    owner_id: ownerId,
    kind: 'child',
    display_name: input.displayName.trim(),
    birth_year: input.birthYear,
    level: input.level,
    daily_goal_xp: 20,
    onboarded: true,
  });
  if (error) throw error.code === '42501' ? new AppError('forbidden') : error;
  await syncNow();
  await queryClient.invalidateQueries({ queryKey: ['learners'] });
  return id;
}

export async function deleteChildProfile(learnerId: string): Promise<void> {
  const { error } = await requireSupabase().from('learners').delete().eq('id', learnerId).eq('kind', 'child');
  if (error) throw error;
  await purgeLearnerData(getDb(), learnerId);
  await queryClient.invalidateQueries({ queryKey: ['learners'] });
}

/** Latest server values (another device of the parent may have changed them). */
export async function fetchParentalControls(learnerId: string): Promise<ParentalControls | null> {
  const { data, error } = await requireSupabase()
    .from('parental_controls')
    .select('learner_id, ai_enabled, allowed_assistants, daily_ai_messages, course_generation_enabled, image_upload_enabled, daily_minutes_limit, updated_at')
    .eq('learner_id', learnerId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const controls: ParentalControls = {
    learnerId: data.learner_id,
    aiEnabled: data.ai_enabled,
    allowedAssistants: data.allowed_assistants as AssistantId[],
    dailyAiMessages: data.daily_ai_messages,
    courseGenerationEnabled: data.course_generation_enabled,
    imageUploadEnabled: data.image_upload_enabled,
    dailyMinutesLimit: data.daily_minutes_limit,
    updatedAt: data.updated_at,
  };
  await upsertControls(getDb(), controls);
  return controls;
}

export async function saveParentalControls(c: ParentalControls): Promise<void> {
  const { data, error } = await requireSupabase()
    .from('parental_controls')
    .update({
      ai_enabled: c.aiEnabled,
      allowed_assistants: c.allowedAssistants,
      daily_ai_messages: c.dailyAiMessages,
      course_generation_enabled: c.courseGenerationEnabled,
      image_upload_enabled: c.imageUploadEnabled,
      daily_minutes_limit: c.dailyMinutesLimit,
    })
    .eq('learner_id', c.learnerId)
    .select('allowed_assistants, updated_at')
    .single();
  if (error) throw error;
  await upsertControls(getDb(), { ...c, allowedAssistants: data.allowed_assistants as AssistantId[], updatedAt: data.updated_at });
  await queryClient.invalidateQueries({ queryKey: ['controls', c.learnerId] });
}

export type ConversationSummary = { id: string; assistantId: AssistantId; title: string; updatedAt: string };

export async function listConversations(learnerId: string, assistantId?: AssistantId, limit = 30): Promise<ConversationSummary[]> {
  let query = requireSupabase()
    .from('conversations')
    .select('id, assistant_id, title, updated_at')
    .eq('learner_id', learnerId)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (assistantId) query = query.eq('assistant_id', assistantId);
  const { data, error } = await query;
  if (error) throw error;
  return data.map((c) => ({ id: c.id, assistantId: c.assistant_id as AssistantId, title: c.title, updatedAt: c.updated_at }));
}
