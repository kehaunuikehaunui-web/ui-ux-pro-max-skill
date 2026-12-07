import { useQuery } from '@tanstack/react-query';

import type { AssistantId } from '@shared/contracts';

import { getDb } from '@/db/client';
import { getCourse, getQuestions, listCourses } from '@/db/content';
import { getProgress, getXpOverview, listAttempts, listBadges, usageSecondsToday } from '@/db/learning';
import { getControls, listMemory } from '@/db/people';
import { getDeck, listCards, listDecks, listDueCards, listSheets, getSheet } from '@/db/revision';
import type { Learner } from '@/db/types';
import { qk } from '@/lib/query';
import { fetchAssistantsStatus } from '@/services/chat';
import { listConversations } from '@/services/family';
import { loadDashboard, loadProfileStats } from '@/services/learning';

/** Local (SQLite) reads wrapped in React Query: cached, refreshed after writes. */
export const useDashboard = (learner: Learner) =>
  useQuery({ queryKey: qk.dashboard(learner.id), queryFn: () => loadDashboard(learner) });

export const useCourses = (learnerId: string, subjectId?: string | null, search?: string) =>
  useQuery({
    queryKey: qk.courses(learnerId, subjectId, search),
    queryFn: () => listCourses(getDb(), { learnerId, subjectId, search }),
  });

export const useCourse = (id: string) => useQuery({ queryKey: qk.course(id), queryFn: () => getCourse(getDb(), id) });

export const useProgress = (learnerId: string, courseId: string) =>
  useQuery({ queryKey: qk.progress(learnerId, courseId), queryFn: () => getProgress(getDb(), learnerId, courseId) });

export const useQuestions = (courseId: string, lessonId?: string | null) =>
  useQuery({ queryKey: qk.questions(courseId, lessonId), queryFn: () => getQuestions(getDb(), courseId, lessonId) });

export const useAttempts = (learnerId: string, courseId?: string) =>
  useQuery({ queryKey: qk.attempts(learnerId, courseId), queryFn: () => listAttempts(getDb(), learnerId, { courseId, limit: 100 }) });

/** Past mock exams (most recent first). */
export const useExamAttempts = (learnerId: string) =>
  useQuery({ queryKey: [...qk.attempts(learnerId), 'exam'], queryFn: () => listAttempts(getDb(), learnerId, { mode: 'exam', limit: 20 }) });

export const useBadges = (learnerId: string) =>
  useQuery({ queryKey: qk.badges(learnerId), queryFn: () => listBadges(getDb(), learnerId) });

export const useXpOverview = (learnerId: string) =>
  useQuery({ queryKey: ['xp', learnerId], queryFn: () => getXpOverview(getDb(), learnerId) });

export const useDecks = (learnerId: string) => useQuery({ queryKey: qk.decks(learnerId), queryFn: () => listDecks(getDb(), learnerId) });

export const useDeck = (id: string) =>
  useQuery({
    queryKey: qk.deck(id),
    queryFn: async () => {
      const deck = await getDeck(getDb(), id);
      return deck ? { deck, cards: await listCards(getDb(), id) } : null;
    },
  });

export const useDueCards = (learnerId: string, deckId?: string) =>
  useQuery({ queryKey: qk.due(learnerId, deckId), queryFn: () => listDueCards(getDb(), learnerId, { deckId, limit: 50 }) });

export const useSheets = (learnerId: string) => useQuery({ queryKey: qk.sheets(learnerId), queryFn: () => listSheets(getDb(), learnerId) });

export const useSheet = (id: string) => useQuery({ queryKey: qk.sheet(id), queryFn: () => getSheet(getDb(), id) });

export const useMemory = (learnerId: string) => useQuery({ queryKey: qk.memory(learnerId), queryFn: () => listMemory(getDb(), learnerId) });

export const useControls = (learnerId: string | null) =>
  useQuery({ queryKey: qk.controls(learnerId), queryFn: () => getControls(getDb(), learnerId as string), enabled: !!learnerId });

/** Seconds of foreground use today for a learner (refreshed by the usage tracker). */
export const useUsageToday = (learnerId: string | null) =>
  useQuery({ queryKey: qk.usage(learnerId), queryFn: () => usageSecondsToday(getDb(), learnerId as string), enabled: !!learnerId });

export const useProfileStats = (learnerId: string) => useQuery({ queryKey: qk.profile(learnerId), queryFn: () => loadProfileStats(learnerId) });

/** Assistants switched off by an administrator (server; refreshed every few minutes). */
export const useAssistantsStatus = (enabled: boolean) =>
  useQuery({ queryKey: qk.assistantsStatus, queryFn: fetchAssistantsStatus, enabled, staleTime: 5 * 60_000, retry: 1 });

/** Conversation history (server, needs a connection). */
export const useConversations = (learnerId: string | null, assistantId?: AssistantId, enabled = true) =>
  useQuery({
    queryKey: qk.conversations(learnerId, assistantId),
    queryFn: () => listConversations(learnerId as string, assistantId),
    enabled: !!learnerId && enabled,
  });
