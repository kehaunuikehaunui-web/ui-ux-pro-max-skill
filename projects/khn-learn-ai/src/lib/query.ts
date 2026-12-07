import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Local SQLite reads are cheap and invalidated explicitly after writes.
      staleTime: 30_000,
      retry: (count, error) => count < 2 && !(error instanceof Error && /forbidden|not_found|invalid/.test(error.message)),
      networkMode: 'offlineFirst',
    },
    mutations: { networkMode: 'offlineFirst' },
  },
});

/** Query keys (single place, to invalidate consistently). */
export const qk = {
  learner: (id: string | null) => ['learner', id] as const,
  learners: (owner: string | null) => ['learners', owner] as const,
  controls: (id: string | null) => ['controls', id] as const,
  subjects: ['subjects'] as const,
  courses: (learnerId: string | null, subjectId?: string | null, search?: string) => ['courses', learnerId, subjectId ?? null, search ?? ''] as const,
  course: (id: string) => ['course', id] as const,
  lesson: (id: string) => ['lesson', id] as const,
  questions: (courseId: string, lessonId?: string | null) => ['questions', courseId, lessonId ?? null] as const,
  progress: (learnerId: string | null, courseId: string) => ['progress', learnerId, courseId] as const,
  dashboard: (learnerId: string | null) => ['dashboard', learnerId] as const,
  profile: (learnerId: string | null) => ['profile', learnerId] as const,
  attempts: (learnerId: string | null, courseId?: string) => ['attempts', learnerId, courseId ?? null] as const,
  badges: (learnerId: string | null) => ['badges', learnerId] as const,
  decks: (learnerId: string | null) => ['decks', learnerId] as const,
  deck: (id: string) => ['deck', id] as const,
  due: (learnerId: string | null, deckId?: string) => ['due', learnerId, deckId ?? null] as const,
  sheets: (learnerId: string | null) => ['sheets', learnerId] as const,
  sheet: (id: string) => ['sheet', id] as const,
  memory: (learnerId: string | null) => ['memory', learnerId] as const,
  usage: (learnerId: string | null) => ['usage', learnerId] as const,
  syncInfo: (userId: string | null) => ['syncInfo', userId] as const,
  conversations: (learnerId: string | null, assistantId?: string) => ['conversations', learnerId, assistantId ?? null] as const,
  messages: (conversationId: string | null) => ['messages', conversationId] as const,
  assistantsConfig: ['assistantsConfig'] as const,
  assistantsStatus: ['assistantsConfig', 'status'] as const,
  admin: (section: string) => ['admin', section] as const,
};

/** After any local learning write: refresh dashboard-like views. */
export function invalidateLearning(learnerId: string | null) {
  void queryClient.invalidateQueries({ queryKey: ['dashboard', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['profile', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['courses', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['progress', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['attempts', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['badges', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['decks', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['due', learnerId] });
  void queryClient.invalidateQueries({ queryKey: ['sheets', learnerId] });
}
