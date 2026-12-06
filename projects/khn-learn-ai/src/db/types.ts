import type { AssistantId, Course, CourseSource, Lesson, Question, SchoolLevel } from '@shared/contracts';

import type { QuestionOutcome } from '@/domain/quiz';
import type { SrsState } from '@/domain/srs';
import type { ToneKey } from '@/theme/themes';

export type DB = import('expo-sqlite').SQLiteDatabase;

export type LearnerKind = 'self' | 'child';

export type Learner = {
  id: string;
  ownerId: string; // auth user id, or 'guest'
  kind: LearnerKind;
  displayName: string;
  birthYear: number;
  level: SchoolLevel;
  goals: string[];
  subjects: string[];
  dailyGoalXp: number;
  avatarTone: ToneKey;
  memoryEnabled: boolean;
  onboarded: boolean;
  updatedAt: string;
  deletedAt: string | null;
};

export type ParentalControls = {
  learnerId: string;
  aiEnabled: boolean;
  allowedAssistants: AssistantId[];
  dailyAiMessages: number;
  courseGenerationEnabled: boolean;
  imageUploadEnabled: boolean;
  dailyMinutesLimit: number | null;
  updatedAt: string;
};

export type Subject = { id: string; position: number; icon: string; tone: ToneKey; nameFr: string; nameEn: string };

export type CourseSummary = Omit<Course, 'lessons' | 'questions'> & {
  version: number;
  lessonCount: number;
  questionCount: number;
  downloaded: boolean;
  bundled: boolean;
  updatedAt: string;
};

export type CourseWithProgress = CourseSummary & {
  completedLessons: number;
  bestQuizPercent: number | null;
  completedAt: string | null;
  lastActivity: string | null;
};

export type CourseDetail = CourseSummary & { lessons: Lesson[]; source: CourseSource };

export type Progress = {
  learnerId: string;
  courseId: string;
  completedLessons: string[];
  lastLessonId: string | null;
  bestQuizPercent: number | null;
  completedAt: string | null;
  updatedAt: string;
};

export type QuizMode = 'lesson' | 'course' | 'smart' | 'exam' | 'generated';

export type QuizAttempt = {
  id: string;
  learnerId: string;
  courseId: string | null;
  mode: QuizMode;
  title: string | null;
  score: number;
  maxScore: number;
  percent: number;
  outcomes: QuestionOutcome[];
  durationSeconds: number;
  completedAt: string;
};

export type XpReason = 'lesson' | 'quiz' | 'flashcards' | 'exam' | 'daily_goal' | 'course' | 'ai_course';

export type Deck = {
  id: string;
  learnerId: string;
  title: string;
  subjectId: string | null;
  courseId: string | null;
  source: 'ai' | 'user' | 'course';
  createdAt: string;
  updatedAt: string;
  cardCount?: number;
  dueCount?: number;
};

export type Flashcard = SrsState & {
  id: string;
  deckId: string;
  learnerId: string;
  front: string;
  back: string;
  createdAt: string;
  updatedAt: string;
};

export type Sheet = {
  id: string;
  learnerId: string;
  courseId: string | null;
  title: string;
  content: string;
  source: 'ai' | 'user';
  createdAt: string;
  updatedAt: string;
};

export type MemoryKind = 'strength' | 'difficulty' | 'preference' | 'goal' | 'note';
export type MemoryItem = {
  id: string;
  learnerId: string;
  kind: MemoryKind;
  content: string;
  source: 'ai' | 'user' | 'system';
  createdAt: string;
  updatedAt: string;
};

export type { Course, Lesson, Question };
