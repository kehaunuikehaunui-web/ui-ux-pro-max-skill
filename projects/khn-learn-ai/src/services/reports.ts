import { requireSupabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

import { AppError } from './errors';

export type ReportTarget = 'course' | 'lesson' | 'question' | 'message';
export type ReportReason = 'incorrect' | 'inappropriate' | 'harmful' | 'other';

/** Files a moderation report (RLS: reporter = caller; staff review it in the admin console). */
export async function sendReport(input: { targetType: ReportTarget; targetId: string; reason: ReportReason; details: string; learnerId: string | null }): Promise<void> {
  const reporterId = useSession.getState().userId;
  if (!reporterId) throw new AppError('account_required');
  const { error } = await requireSupabase()
    .from('content_reports')
    .insert({
      reporter_id: reporterId,
      learner_id: input.learnerId,
      target_type: input.targetType,
      target_id: input.targetId,
      reason: input.reason,
      details: input.details.trim().slice(0, 1000),
    });
  if (error) throw error;
}
