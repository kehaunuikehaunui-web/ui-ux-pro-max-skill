/**
 * Contracts shared by the mobile app (Metro/TypeScript) and the Supabase Edge
 * Functions (Deno). This file must only import `zod` (resolved by npm in the
 * app and by the function's deno.json import map in Deno) so that both
 * runtimes validate exactly the same shapes.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Identifiers
// ---------------------------------------------------------------------------

export const ASSISTANT_IDS = [
  'teacher',
  'math',
  'language',
  'science',
  'coding',
  'exam',
  'creator',
  'voice',
] as const;
export const AssistantIdSchema = z.enum(ASSISTANT_IDS);
export type AssistantId = z.infer<typeof AssistantIdSchema>;

export const SCHOOL_LEVELS = ['primaire', 'college', 'lycee', 'superieur', 'adulte'] as const;
export const SchoolLevelSchema = z.enum(SCHOOL_LEVELS);
export type SchoolLevel = z.infer<typeof SchoolLevelSchema>;

export const SUBJECT_IDS = [
  'maths',
  'francais',
  'langues',
  'sciences',
  'histoire-geo',
  'programmation',
  'methodologie',
  'professionnel',
] as const;
export const SubjectIdSchema = z.enum(SUBJECT_IDS);
export type SubjectId = z.infer<typeof SubjectIdSchema>;

export const LANGUAGE_CODES = ['fr', 'en', 'es', 'de', 'it', 'pt', 'ar', 'zh'] as const;
export const LanguageCodeSchema = z.enum(LANGUAGE_CODES);
export type LanguageCode = z.infer<typeof LanguageCodeSchema>;

export const QUESTION_TYPES = [
  'single_choice',
  'multiple_choice',
  'true_false',
  'short_text',
  'numeric',
] as const;
export const QuestionTypeSchema = z.enum(QUESTION_TYPES);
export type QuestionType = z.infer<typeof QuestionTypeSchema>;

// ---------------------------------------------------------------------------
// Pedagogical content (stored in Postgres + SQLite)
// ---------------------------------------------------------------------------

export const QuestionAnswerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('single_choice'), index: z.number().int().min(0) }),
  z.object({
    kind: z.literal('multiple_choice'),
    indices: z.array(z.number().int().min(0)).min(1),
  }),
  z.object({ kind: z.literal('true_false'), value: z.boolean() }),
  z.object({
    kind: z.literal('short_text'),
    accepted: z.array(z.string().min(1)).min(1),
    /** Spelling is what is assessed: accents count and no typo is tolerated. */
    strict: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('numeric'),
    value: z.number(),
    tolerance: z.number().min(0).optional(),
  }),
]);
export type QuestionAnswer = z.infer<typeof QuestionAnswerSchema>;

export const QuestionSchema = z
  .object({
    id: z.string().min(1),
    lessonId: z.string().nullable().optional(),
    position: z.number().int().min(0),
    type: QuestionTypeSchema,
    prompt: z.string().min(1).max(2000),
    choices: z.array(z.string().min(1).max(500)).max(8),
    answer: QuestionAnswerSchema,
    explanation: z.string().max(4000),
    difficulty: z.number().int().min(1).max(3),
  })
  .superRefine((q, ctx) => {
    if (q.type !== q.answer.kind) {
      ctx.addIssue({ code: 'custom', message: 'answer kind must match question type' });
      return;
    }
    if (q.answer.kind === 'single_choice') {
      if (q.choices.length < 2 || q.answer.index >= q.choices.length) {
        ctx.addIssue({ code: 'custom', message: 'single_choice needs ≥2 choices and a valid index' });
      }
    }
    if (q.answer.kind === 'multiple_choice') {
      const { indices } = q.answer;
      if (
        q.choices.length < 2 ||
        indices.some((i) => i >= q.choices.length) ||
        new Set(indices).size !== indices.length
      ) {
        ctx.addIssue({ code: 'custom', message: 'multiple_choice indices invalid' });
      }
    }
  });
export type Question = z.infer<typeof QuestionSchema>;

export const LessonSchema = z.object({
  id: z.string().min(1),
  position: z.number().int().min(0),
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(60000),
  keyPoints: z.array(z.string().min(1).max(500)).max(12),
  durationMinutes: z.number().int().min(1).max(240),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const COURSE_SOURCES = ['official', 'ai', 'user'] as const;
export type CourseSource = (typeof COURSE_SOURCES)[number];

export const CourseSchema = z.object({
  id: z.string().min(1),
  subjectId: SubjectIdSchema,
  title: z.string().min(1).max(200),
  summary: z.string().min(1).max(1000),
  level: SchoolLevelSchema,
  ageMin: z.number().int().min(3).max(99),
  ageMax: z.number().int().min(3).max(120),
  locale: z.string().min(2).max(10),
  durationMinutes: z.number().int().min(1).max(2000),
  source: z.enum(COURSE_SOURCES),
  tags: z.array(z.string()).max(12),
  lessons: z.array(LessonSchema).min(1).max(30),
  questions: z.array(QuestionSchema).max(100),
  ownerLearnerId: z.string().nullable().optional(),
  updatedAt: z.string().optional(),
});
export type Course = z.infer<typeof CourseSchema>;

// ---------------------------------------------------------------------------
// AI output shapes (flat, structured-output friendly). Every object is closed
// and every field required (nullable instead of optional) so the JSON schema
// sent to the model is strict.
// ---------------------------------------------------------------------------

export const AiQuestionSchema = z.object({
  type: QuestionTypeSchema,
  prompt: z.string(),
  choices: z.array(z.string()),
  correct_indices: z.array(z.number().int()),
  correct_bool: z.boolean().nullable(),
  accepted_answers: z.array(z.string()),
  /** true when spelling itself is assessed (dictation, conjugation, vocabulary). */
  strict_spelling: z.boolean(),
  numeric_value: z.number().nullable(),
  tolerance: z.number().nullable(),
  explanation: z.string(),
  difficulty: z.number().int(),
  lesson_index: z.number().int().nullable(),
});
export type AiQuestion = z.infer<typeof AiQuestionSchema>;

export const CourseOutlineSchema = z.object({
  title: z.string(),
  summary: z.string(),
  subject_id: SubjectIdSchema,
  level: SchoolLevelSchema,
  age_min: z.number().int(),
  age_max: z.number().int(),
  tags: z.array(z.string()),
  lessons: z.array(
    z.object({
      title: z.string(),
      objective: z.string(),
      outline: z.array(z.string()),
    }),
  ),
});
export type CourseOutline = z.infer<typeof CourseOutlineSchema>;

export const CourseDraftSchema = z.object({
  lessons: z.array(
    z.object({
      title: z.string(),
      content_markdown: z.string(),
      key_points: z.array(z.string()),
      duration_minutes: z.number().int(),
    }),
  ),
});
export type CourseDraft = z.infer<typeof CourseDraftSchema>;

export const QuizOutputSchema = z.object({
  questions: z.array(AiQuestionSchema),
});
export type QuizOutput = z.infer<typeof QuizOutputSchema>;

export const ReviewOutputSchema = z.object({
  approved: z.boolean(),
  age_appropriate: z.boolean(),
  factual_issues: z.array(
    z.object({ location: z.string(), problem: z.string(), fix: z.string() }),
  ),
  pedagogy_notes: z.array(z.string()),
  corrected_lessons: z.array(
    z.object({ lesson_index: z.number().int(), content_markdown: z.string() }),
  ),
  removed_question_indices: z.array(z.number().int()),
});
export type ReviewOutput = z.infer<typeof ReviewOutputSchema>;

export const SheetOutputSchema = z.object({
  title: z.string(),
  content_markdown: z.string(),
});
export type SheetOutput = z.infer<typeof SheetOutputSchema>;

export const FlashcardsOutputSchema = z.object({
  cards: z.array(z.object({ front: z.string(), back: z.string() })),
});
export type FlashcardsOutput = z.infer<typeof FlashcardsOutputSchema>;

export const ExamOutputSchema = z.object({
  title: z.string(),
  instructions: z.string(),
  questions: z.array(
    AiQuestionSchema.extend({
      points: z.number(),
      open_answer_rubric: z.string().nullable(),
    }),
  ),
});
export type ExamOutput = z.infer<typeof ExamOutputSchema>;

export const ExamCorrectionOutputSchema = z.object({
  items: z.array(
    z.object({
      question_index: z.number().int(),
      awarded_points: z.number(),
      feedback: z.string(),
    }),
  ),
  overall_feedback: z.string(),
});
export type ExamCorrectionOutput = z.infer<typeof ExamCorrectionOutputSchema>;

export const SummaryOutputSchema = z.object({
  title: z.string(),
  summary_markdown: z.string(),
  key_points: z.array(z.string()),
  glossary: z.array(z.object({ term: z.string(), definition: z.string() })),
});
export type SummaryOutput = z.infer<typeof SummaryOutputSchema>;

export const TranslationOutputSchema = z.object({
  detected_source_language: z.string(),
  translation: z.string(),
  notes: z.array(z.string()),
  vocabulary: z.array(z.object({ source: z.string(), target: z.string(), note: z.string() })),
});
export type TranslationOutput = z.infer<typeof TranslationOutputSchema>;

export const CorrectionOutputSchema = z.object({
  is_correct: z.boolean(),
  explanation_markdown: z.string(),
  tip: z.string(),
});
export type CorrectionOutput = z.infer<typeof CorrectionOutputSchema>;

// ---------------------------------------------------------------------------
// Requests sent by the app to the `ai-gateway` Edge Function
// ---------------------------------------------------------------------------

const MAX_BASE64_BYTES = 7_000_000; // ≈ 5 MB binary

export const AttachmentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('image'),
    mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
    data: z.string().min(1).max(MAX_BASE64_BYTES),
  }),
  z.object({
    kind: z.literal('pdf'),
    data: z.string().min(1).max(MAX_BASE64_BYTES),
    name: z.string().max(200).optional(),
  }),
  z.object({
    kind: z.literal('text'),
    text: z.string().min(1).max(120_000),
    name: z.string().max(200).optional(),
  }),
]);
export type Attachment = z.infer<typeof AttachmentSchema>;

const base = {
  learnerId: z.uuid(),
};

export const ChatRequestSchema = z.object({
  action: z.literal('chat'),
  ...base,
  assistantId: AssistantIdSchema,
  conversationId: z.uuid().nullable().optional(),
  message: z.string().min(1).max(8000),
  attachments: z.array(AttachmentSchema).max(3).optional(),
  context: z
    .object({
      courseTitle: z.string().max(200).optional(),
      lessonExcerpt: z.string().max(6000).optional(),
      practiceLanguage: LanguageCodeSchema.optional(),
    })
    .optional(),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const CoursePlanRequestSchema = z.object({
  action: z.literal('course.plan'),
  ...base,
  topic: z.string().min(2).max(300),
  subjectId: SubjectIdSchema.nullable().optional(),
  level: SchoolLevelSchema,
  lessonCount: z.number().int().min(2).max(6),
});

export const CourseWriteRequestSchema = z.object({
  action: z.literal('course.write'),
  ...base,
  outline: CourseOutlineSchema,
});

export const CourseQuizRequestSchema = z.object({
  action: z.literal('course.quiz'),
  ...base,
  outline: CourseOutlineSchema,
  draft: CourseDraftSchema,
  questionCount: z.number().int().min(3).max(15),
});

export const CourseReviewRequestSchema = z.object({
  action: z.literal('course.review'),
  ...base,
  outline: CourseOutlineSchema,
  draft: CourseDraftSchema,
  quiz: QuizOutputSchema,
});

export const CourseSaveRequestSchema = z.object({
  action: z.literal('course.save'),
  ...base,
  outline: CourseOutlineSchema,
  draft: CourseDraftSchema,
  quiz: QuizOutputSchema,
  review: ReviewOutputSchema,
});

export const SheetRequestSchema = z.object({
  action: z.literal('sheet.generate'),
  ...base,
  topic: z.string().min(2).max(300),
  sourceText: z.string().max(60000).optional(),
});

export const FlashcardsRequestSchema = z.object({
  action: z.literal('flashcards.generate'),
  ...base,
  topic: z.string().min(2).max(300),
  sourceText: z.string().max(60000).optional(),
  count: z.number().int().min(3).max(20),
});

export const QuizRequestSchema = z.object({
  action: z.literal('quiz.generate'),
  ...base,
  topic: z.string().min(2).max(300),
  sourceText: z.string().max(60000).optional(),
  count: z.number().int().min(3).max(15),
});

export const ExamRequestSchema = z.object({
  action: z.literal('exam.generate'),
  ...base,
  subjectId: SubjectIdSchema,
  level: SchoolLevelSchema,
  topic: z.string().max(300).optional(),
  durationMinutes: z.number().int().min(10).max(180),
  questionCount: z.number().int().min(4).max(20),
});

export const ExamCorrectRequestSchema = z.object({
  action: z.literal('exam.correct'),
  ...base,
  exam: ExamOutputSchema,
  answers: z.array(z.object({ questionIndex: z.number().int(), answer: z.string().max(6000) })),
});

export const SummarizeRequestSchema = z.object({
  action: z.literal('document.summarize'),
  ...base,
  length: z.enum(['short', 'detailed']),
  attachment: AttachmentSchema,
});

export const TranslateRequestSchema = z.object({
  action: z.literal('translate'),
  ...base,
  text: z.string().min(1).max(6000),
  source: LanguageCodeSchema.nullable(),
  target: LanguageCodeSchema,
});

export const CorrectAnswerRequestSchema = z.object({
  action: z.literal('answer.correct'),
  ...base,
  question: z.string().min(1).max(2000),
  expected: z.string().max(2000),
  answer: z.string().max(4000),
  explanation: z.string().max(4000).optional(),
});

export const AiRequestSchema = z.discriminatedUnion('action', [
  ChatRequestSchema,
  CoursePlanRequestSchema,
  CourseWriteRequestSchema,
  CourseQuizRequestSchema,
  CourseReviewRequestSchema,
  CourseSaveRequestSchema,
  SheetRequestSchema,
  FlashcardsRequestSchema,
  QuizRequestSchema,
  ExamRequestSchema,
  ExamCorrectRequestSchema,
  SummarizeRequestSchema,
  TranslateRequestSchema,
  CorrectAnswerRequestSchema,
]);
export type AiRequest = z.infer<typeof AiRequestSchema>;
export type AiAction = AiRequest['action'];

// ---------------------------------------------------------------------------
// Errors and streaming events
// ---------------------------------------------------------------------------

export const AI_ERROR_CODES = [
  'unauthorized',
  'forbidden',
  'invalid_request',
  'not_found',
  'ai_not_configured',
  'ai_disabled',
  'assistant_not_allowed',
  'feature_not_allowed',
  'rate_limited',
  'blocked',
  'refused',
  'invalid_output',
  'upstream_error',
  'internal',
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export type AiErrorBody = {
  error: AiErrorCode;
  message: string;
  details?: unknown;
};

/** Server-sent events emitted by the `chat` action. */
export type ChatStreamEvent =
  | { type: 'meta'; conversationId: string; assistantId: AssistantId; model: string }
  | { type: 'delta'; text: string }
  | { type: 'replace'; text: string; reason: 'moderation' }
  | { type: 'done'; messageId: string; stopReason: string | null }
  | { type: 'error'; error: AiErrorCode; message: string };
