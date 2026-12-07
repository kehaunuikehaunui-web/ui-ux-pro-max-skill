/**
 * Non-streaming actions: the course creation agents (planner, parallel lesson
 * writers, quiz author, reviewer, save) and the learning tools (revision sheet,
 * flashcards, quiz, mock exam and its correction, summary, translation,
 * answer correction). Each returns the JSON body declared in AiResponseMap.
 */
import {
  type AiRequestOf,
  type AiResponseMap,
  type Attachment,
  CorrectionOutputSchema,
  CourseDraftSchema,
  CourseOutlineSchema,
  ExamCorrectionOutputSchema,
  ExamOutputSchema,
  FlashcardsOutputSchema,
  type JsonAction,
  LessonDraftSchema,
  type Question,
  QuizOutputSchema,
  ReviewOutputSchema,
  SheetOutputSchema,
  SummaryOutputSchema,
  TranslationOutputSchema,
} from '@shared/contracts.ts';
import { normalizeAiQuestion, normalizeAiQuestions } from '@shared/normalize.ts';
import type { z } from 'zod';

import { audienceOf, logUsage, moderateInput, moderateOutput, type ReadyDeps, UsageMeter, usageStatusFor } from './context.ts';
import { GatewayError } from './errors.ts';
import type { ContentPart } from './llm.ts';
import { tokenBudget } from './policy.ts';
import * as P from './prompts.ts';
import {
  assembleCourse,
  assertOutline,
  clampText,
  filterQuizQuestions,
  sanitizeLessonDraft,
  sanitizeOutline,
  sanitizeReview,
  scalePoints,
} from './sanitize.ts';
import { signReview, verifyReview } from './signing.ts';
import type { Effort, RequestContext } from './types.ts';

type Run<A extends JsonAction> = (
  req: AiRequestOf<A>,
  ctx: RequestContext,
  deps: ReadyDeps,
  meter: UsageMeter,
  signal: AbortSignal,
) => Promise<AiResponseMap[A]>;

type Call = { userId: string; signal: AbortSignal };

const uuid = () => crypto.randomUUID();
const maxEffort = (a: Effort, b: Effort): Effort => (['low', 'medium', 'high'].indexOf(a) >= ['low', 'medium', 'high'].indexOf(b) ? a : b);

async function structured<T>(
  deps: ReadyDeps,
  ctx: RequestContext,
  meter: UsageMeter,
  call: Call,
  opts: { system: string; content: string | ContentPart[]; schema: z.ZodType<T>; baseTokens: number; effort?: Effort },
): Promise<T> {
  const effort = opts.effort ?? ctx.assistant.effort;
  const result = await deps.llm.structured({
    model: ctx.assistant.model,
    effort,
    system: opts.system,
    content: opts.content,
    schema: opts.schema,
    maxTokens: tokenBudget(opts.baseTokens, effort),
    userId: call.userId,
    signal: call.signal,
  });
  meter.add(result.usage, result.model);
  return result.data;
}

/** Output moderation for minors: generated content is withheld when flagged. */
async function guardOutput(deps: ReadyDeps, ctx: RequestContext, meter: UsageMeter, value: unknown, signal: AbortSignal) {
  const category = await moderateOutput(deps, ctx, meter, typeof value === 'string' ? value : JSON.stringify(value), signal);
  if (category) throw new GatewayError('blocked', 'output_blocked', { details: { category } });
}

/** For tools, a self-harm signal from a minor is answered with the support screen in the app. */
async function guardInput(
  deps: ReadyDeps,
  ctx: RequestContext,
  meter: UsageMeter,
  input: Parameters<typeof moderateInput>[3],
  signal: AbortSignal,
) {
  const verdict = await moderateInput(deps, ctx, meter, input, signal);
  if (verdict === 'support') throw new GatewayError('blocked', 'content_blocked', { details: { category: 'self_harm' } });
}

function sourceBlock(topic: string, sourceText?: string): string {
  return `<source_text>\nTopic: ${topic}\n${sourceText ? `\nReference material:\n${sourceText}` : ''}\n</source_text>`;
}

export function attachmentParts(attachments: Attachment[]): ContentPart[] {
  return attachments.map((a): ContentPart => {
    switch (a.kind) {
      case 'image':
        return { type: 'image', source: { type: 'base64', media_type: a.mediaType, data: a.data } };
      case 'pdf':
        return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.data }, ...(a.name ? { title: a.name } : {}) };
      case 'text':
        return { type: 'document', source: { type: 'text', media_type: 'text/plain', data: a.text }, ...(a.name ? { title: a.name } : {}) };
    }
  });
}

/** What the moderation classifier sees for uploads (images and PDFs only for minors: cost/benefit). */
export function attachmentModeration(attachments: Attachment[], isMinor: boolean) {
  return {
    text: attachments.map((a) => (a.kind === 'text' ? a.text : '')).join('\n'),
    images: isMinor
      ? attachments.flatMap((a) => (a.kind === 'image' ? [{ mediaType: a.mediaType, data: a.data }] : []))
      : [],
    documents: isMinor ? attachments.flatMap((a) => (a.kind === 'pdf' ? [{ data: a.data }] : [])) : [],
  };
}

function reviewPayload(req: { outline: unknown; draft: unknown; quiz: unknown }, review: unknown) {
  // Re-parsing gives a stable key order, identical when the app sends the objects back.
  return {
    outline: CourseOutlineSchema.parse(req.outline),
    draft: CourseDraftSchema.parse(req.draft),
    quiz: QuizOutputSchema.parse(req.quiz),
    review: ReviewOutputSchema.parse(review),
  };
}

// ---------------------------------------------------------------------------
// Course creation agents
// ---------------------------------------------------------------------------

const coursePlan: Run<'course.plan'> = async (req, ctx, deps, meter, signal) => {
  const call = { userId: ctx.user.id, signal };
  await guardInput(deps, ctx, meter, { text: req.topic }, signal);
  const raw = await structured(deps, ctx, meter, call, {
    system: P.plannerPrompt(audienceOf(ctx)),
    content: P.plannerInput(req.topic, req.level, req.lessonCount, req.subjectId),
    schema: CourseOutlineSchema,
    baseTokens: 6_000,
  });
  const outline = sanitizeOutline(raw, { lessonCount: req.lessonCount, subjectId: req.subjectId, level: req.level, fallbackTitle: req.topic });
  if (outline.lessons.length < 2) throw new GatewayError('invalid_output', 'outline_too_short');
  await guardOutput(deps, ctx, meter, outline, signal);
  return { outline };
};

const courseWrite: Run<'course.write'> = async (req, ctx, deps, meter, signal) => {
  assertOutline(req.outline);
  const target = req.outline.lessons[req.lessonIndex];
  if (!target) throw new GatewayError('invalid_request', 'lesson_index_out_of_range');
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.writerPrompt(audienceOf(ctx), ctx.assistant.id),
    content: P.writerInput(req.outline, req.lessonIndex),
    schema: LessonDraftSchema,
    baseTokens: 10_000,
  });
  const lesson = sanitizeLessonDraft(raw, target.title);
  await guardOutput(deps, ctx, meter, lesson.content_markdown, signal);
  return { lesson };
};

function assertDraft(req: { outline: { lessons: unknown[] }; draft: { lessons: unknown[] } }) {
  if (req.draft.lessons.length !== req.outline.lessons.length) throw new GatewayError('invalid_request', 'draft_does_not_match_outline');
}

const courseQuiz: Run<'course.quiz'> = async (req, ctx, deps, meter, signal) => {
  assertOutline(req.outline);
  assertDraft(req);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.quizAuthorPrompt(audienceOf(ctx)),
    content: `${P.courseMaterial(req.outline, req.draft)}\n\nWrite exactly ${req.questionCount} questions.`,
    schema: QuizOutputSchema,
    baseTokens: 10_000,
  });
  const questions = filterQuizQuestions(raw.questions, req.draft.lessons.length, req.questionCount);
  if (questions.length === 0) throw new GatewayError('invalid_output', 'no_valid_question');
  await guardOutput(deps, ctx, meter, questions, signal);
  return { quiz: { questions } };
};

const courseReview: Run<'course.review'> = async (req, ctx, deps, meter, signal) => {
  assertOutline(req.outline);
  assertDraft(req);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.reviewerPrompt(audienceOf(ctx)),
    content: P.courseMaterial(req.outline, req.draft, req.quiz),
    schema: ReviewOutputSchema,
    baseTokens: 16_000,
    effort: maxEffort(ctx.assistant.effort, 'medium'),
  });
  const review = sanitizeReview(raw, req.draft.lessons.length, req.quiz.questions.length);
  if (review.corrected_lessons.length > 0) {
    await guardOutput(deps, ctx, meter, review.corrected_lessons.map((c) => c.content_markdown).join('\n\n'), signal);
  }
  const reviewToken = await signReview(deps.config.signingSecret, ctx.learner.id, reviewPayload(req, review), deps.now().getTime());
  return { review, reviewToken };
};

const courseSave: Run<'course.save'> = async (req, ctx, deps) => {
  const payload = reviewPayload(req, req.review);
  const valid = await verifyReview(deps.config.signingSecret, ctx.learner.id, payload, req.reviewToken, deps.now().getTime());
  if (!valid) throw new GatewayError('forbidden', 'invalid_review_token');
  if (!req.review.approved || !req.review.age_appropriate) throw new GatewayError('refused', 'review_rejected');
  const course = assembleCourse({
    outline: payload.outline,
    draft: payload.draft,
    quiz: payload.quiz,
    review: payload.review,
    learnerId: ctx.learner.id,
    locale: ctx.locale,
    makeId: uuid,
    nowIso: deps.now().toISOString(),
  });
  await deps.store.insertCourse(course, { ownerId: ctx.user.id, ownerLearnerId: ctx.learner.id, locale: ctx.locale });
  return { course };
};

// ---------------------------------------------------------------------------
// Learning tools
// ---------------------------------------------------------------------------

const sheetGenerate: Run<'sheet.generate'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, { text: `${req.topic}\n${req.sourceText ?? ''}` }, signal);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.sheetPrompt(audienceOf(ctx)),
    content: sourceBlock(req.topic, req.sourceText),
    schema: SheetOutputSchema,
    baseTokens: 8_000,
  });
  const content = raw.content_markdown.trim();
  if (content.length < 20) throw new GatewayError('invalid_output', 'sheet_empty');
  const sheet = { title: clampText(raw.title, 160) || clampText(req.topic, 160), content_markdown: clampText(content, 40_000) };
  await guardOutput(deps, ctx, meter, sheet.content_markdown, signal);
  return { sheet };
};

const flashcardsGenerate: Run<'flashcards.generate'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, { text: `${req.topic}\n${req.sourceText ?? ''}` }, signal);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.flashcardsPrompt(audienceOf(ctx), req.count),
    content: sourceBlock(req.topic, req.sourceText),
    schema: FlashcardsOutputSchema,
    baseTokens: 5_000,
  });
  const seen = new Set<string>();
  const cards = raw.cards
    .map((c) => ({ front: clampText(c.front, 500), back: clampText(c.back, 1000) }))
    .filter((c) => c.front && c.back && !seen.has(c.front.toLowerCase()) && seen.add(c.front.toLowerCase()))
    .slice(0, req.count);
  if (cards.length === 0) throw new GatewayError('invalid_output', 'no_valid_card');
  await guardOutput(deps, ctx, meter, cards, signal);
  return { cards };
};

const quizGenerate: Run<'quiz.generate'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, { text: `${req.topic}\n${req.sourceText ?? ''}` }, signal);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.quizPrompt(audienceOf(ctx), req.count),
    content: sourceBlock(req.topic, req.sourceText),
    schema: QuizOutputSchema,
    baseTokens: 8_000,
  });
  const questions = normalizeAiQuestions(raw.questions.slice(0, req.count), uuid);
  if (questions.length === 0) throw new GatewayError('invalid_output', 'no_valid_question');
  await guardOutput(deps, ctx, meter, questions, signal);
  return { title: clampText(req.topic, 160), questions };
};

const examGenerate: Run<'exam.generate'> = async (req, ctx, deps, meter, signal) => {
  if (req.topic) await guardInput(deps, ctx, meter, { text: req.topic }, signal);
  const audience = { ...audienceOf(ctx), level: req.level };
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.examPrompt(audience, req),
    content: `<source_text>\nSubject: ${req.subjectId}\nLevel: ${req.level}\n${req.topic ? `Focus: ${req.topic}` : 'Focus: the main skills of the level'}\n</source_text>`,
    schema: ExamOutputSchema,
    baseTokens: 12_000,
  });
  const kept: Array<{ question: Question; points: number }> = [];
  for (const q of raw.questions.slice(0, req.questionCount)) {
    const question = normalizeAiQuestion({ ...q, lesson_index: null }, { id: uuid(), position: kept.length });
    if (question) kept.push({ question, points: q.points });
  }
  if (kept.length < Math.min(4, req.questionCount)) throw new GatewayError('invalid_output', 'exam_too_short');
  const points = scalePoints(kept.map((k) => k.points));
  const items = kept.map((k, i) => ({ question: k.question, points: points[i] ?? 1 }));
  await guardOutput(deps, ctx, meter, items.map((i) => i.question), signal);
  return {
    title: clampText(raw.title, 160) || 'Examen blanc',
    instructions: clampText(raw.instructions, 1000),
    durationMinutes: req.durationMinutes,
    items,
  };
};

const examCorrect: Run<'exam.correct'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, { text: req.items.map((i) => i.answer).join('\n') }, signal);
  const list = req.items
    .map(
      (item, i) =>
        `Item ${i}: (${item.points} pt, ${item.correct ? 'correct' : 'wrong'})\nQuestion: ${item.question}\nExpected: ${item.expected}\nLearner answer: ${item.answer || '(no answer)'}`,
    )
    .join('\n\n');
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.examCorrectionPrompt(audienceOf(ctx)),
    content: `<source_text>\nExam: ${req.title}\nGrade: ${req.grade20}/20\n\n${list}\n</source_text>`,
    schema: ExamCorrectionOutputSchema,
    baseTokens: 8_000,
  });
  const seen = new Set<number>();
  const correction = {
    items: raw.items
      .filter((i) => i.question_index >= 0 && i.question_index < req.items.length && !seen.has(i.question_index) && seen.add(i.question_index))
      .map((i) => ({ question_index: i.question_index, feedback: clampText(i.feedback, 1000) })),
    overall_feedback: clampText(raw.overall_feedback, 2000),
    advice: raw.advice.map((a) => clampText(a, 300)).filter(Boolean).slice(0, 8),
  };
  await guardOutput(deps, ctx, meter, correction, signal);
  return { correction };
};

const documentSummarize: Run<'document.summarize'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, attachmentModeration([req.attachment], ctx.isMinor), signal);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.summaryPrompt(audienceOf(ctx), req.length),
    content: [
      ...attachmentParts([req.attachment]),
      { type: 'text', text: 'Summarize the attached document for the learner.' },
    ],
    schema: SummaryOutputSchema,
    baseTokens: req.length === 'detailed' ? 12_000 : 6_000,
  });
  const summary = {
    title: clampText(raw.title, 160) || 'Résumé',
    summary_markdown: clampText(raw.summary_markdown, 20_000),
    key_points: raw.key_points.map((k) => clampText(k, 300)).filter(Boolean).slice(0, 12),
    glossary: raw.glossary
      .map((g) => ({ term: clampText(g.term, 120), definition: clampText(g.definition, 400) }))
      .filter((g) => g.term && g.definition)
      .slice(0, 15),
  };
  await guardOutput(deps, ctx, meter, summary, signal);
  return { summary };
};

const translate: Run<'translate'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, { text: req.text }, signal);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.translationPrompt(audienceOf(ctx), req.source, req.target),
    content: `<source_text>\n${req.text}\n</source_text>`,
    schema: TranslationOutputSchema,
    baseTokens: 6_000,
  });
  const translation = {
    detected_source_language: clampText(raw.detected_source_language, 10).toLowerCase(),
    translation: clampText(raw.translation, 20_000),
    notes: raw.notes.map((n) => clampText(n, 400)).filter(Boolean).slice(0, 6),
    vocabulary: raw.vocabulary
      .map((v) => ({ source: clampText(v.source, 120), target: clampText(v.target, 120), note: clampText(v.note, 200) }))
      .filter((v) => v.source && v.target)
      .slice(0, 12),
  };
  if (!translation.translation) throw new GatewayError('invalid_output', 'translation_empty');
  await guardOutput(deps, ctx, meter, translation, signal);
  return { translation };
};

const answerCorrect: Run<'answer.correct'> = async (req, ctx, deps, meter, signal) => {
  await guardInput(deps, ctx, meter, { text: req.answer }, signal);
  const raw = await structured(deps, ctx, meter, { userId: ctx.user.id, signal }, {
    system: P.correctionPrompt(audienceOf(ctx)),
    content: `<source_text>\nQuestion: ${req.question}\nExpected answer: ${req.expected}\n${
      req.explanation ? `Reference explanation: ${req.explanation}\n` : ''
    }Learner answer: ${req.answer || '(no answer)'}\n</source_text>`,
    schema: CorrectionOutputSchema,
    baseTokens: 4_000,
  });
  const correction = {
    is_correct: raw.is_correct,
    explanation_markdown: clampText(raw.explanation_markdown, 4000),
    tip: clampText(raw.tip, 400),
  };
  await guardOutput(deps, ctx, meter, correction, signal);
  return { correction };
};

const RUNNERS: { [A in JsonAction]: Run<A> } = {
  'course.plan': coursePlan,
  'course.write': courseWrite,
  'course.quiz': courseQuiz,
  'course.review': courseReview,
  'course.save': courseSave,
  'sheet.generate': sheetGenerate,
  'flashcards.generate': flashcardsGenerate,
  'quiz.generate': quizGenerate,
  'exam.generate': examGenerate,
  'exam.correct': examCorrect,
  'document.summarize': documentSummarize,
  translate,
  'answer.correct': answerCorrect,
};

/** Runs one JSON action and records its usage (ok, blocked, refused or error). */
export async function runJsonAction<A extends JsonAction>(
  req: AiRequestOf<A>,
  ctx: RequestContext,
  deps: ReadyDeps,
  signal: AbortSignal,
): Promise<AiResponseMap[A]> {
  const action = (req as AiRequestOf<JsonAction>).action as A;
  const run = RUNNERS[action] as Run<A>;
  const meter = new UsageMeter();
  const metered = action !== 'course.save';
  try {
    const body = await run(req, ctx, deps, meter, signal);
    if (metered) await logUsage(deps, ctx, action, meter, 'ok');
    return body;
  } catch (error) {
    meter.addFromError(error);
    if (metered) await logUsage(deps, ctx, action, meter, usageStatusFor(error));
    throw error;
  }
}
