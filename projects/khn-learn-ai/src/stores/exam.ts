import type { Question, SchoolLevel, SubjectId } from '@shared/contracts';
import { create } from 'zustand';

/** A generated mock exam, kept in memory between the setup screen and the session screen. */
export type MockExam = {
  id: string;
  learnerId: string;
  subjectId: SubjectId;
  level: SchoolLevel;
  title: string;
  instructions: string;
  durationMinutes: number;
  items: { question: Question; points: number }[];
  /** Set once the timer starts: a started exam cannot be resumed. */
  started: boolean;
};

type ExamState = {
  current: MockExam | null;
  setCurrent: (exam: MockExam | null) => void;
  markStarted: (id: string) => void;
};

/**
 * Deliberately not persisted: an unfinished exam is not resumed after the app
 * restarts (the timer would be meaningless); the session screen says so.
 */
export const useExamStore = create<ExamState>()((set) => ({
  current: null,
  setCurrent: (current) => set({ current }),
  markStarted: (id) => set((s) => (s.current?.id === id ? { current: { ...s.current, started: true } } : s)),
}));

/** Points per question id, used to weight the grade. */
export function examWeights(exam: Pick<MockExam, 'items'>): Record<string, number> {
  return Object.fromEntries(exam.items.map((item) => [item.question.id, item.points]));
}
