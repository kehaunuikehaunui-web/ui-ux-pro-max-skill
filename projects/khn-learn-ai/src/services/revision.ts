import type { Question, SummaryOutput } from '@shared/contracts';
import type { TFunction } from 'i18next';

import { getDb } from '@/db/client';
import { createDeck, saveSheet } from '@/db/revision';
import type { CourseDetail, Learner } from '@/db/types';
import { buildCardsFromQuestions, buildSheetMarkdown, buildSummarySheetMarkdown } from '@/domain/revision-builders';
import { invalidateLearning } from '@/lib/query';

import { scheduleSync } from './sync';

export async function createSheetFromCourse(learner: Learner, course: CourseDetail, t: TFunction): Promise<string> {
  const id = await saveSheet(getDb(), {
    learnerId: learner.id,
    courseId: course.id,
    title: course.title,
    content: buildSheetMarkdown(course, t('lesson.keyPoints')),
    source: 'user',
  });
  invalidateLearning(learner.id);
  scheduleSync();
  return id;
}

/** Saves an AI document summary as a revision sheet (synced like any sheet). */
export async function createSheetFromSummary(learner: Learner, summary: SummaryOutput, t: TFunction): Promise<string> {
  const id = await saveSheet(getDb(), {
    learnerId: learner.id,
    title: summary.title.trim() || t('tools.sheetTitle'),
    content: buildSummarySheetMarkdown(summary, { summary: t('tools.summary'), keyPoints: t('tools.keyPoints'), glossary: t('tools.glossary') }),
    source: 'ai',
  });
  invalidateLearning(learner.id);
  scheduleSync();
  return id;
}

export async function createDeckFromCourse(learner: Learner, course: CourseDetail, questions: Question[], t: TFunction): Promise<{ deckId: string; count: number }> {
  const cards = buildCardsFromQuestions(questions, { true: t('quiz.trueLabel'), false: t('quiz.falseLabel') });
  const deckId = await createDeck(getDb(), {
    learnerId: learner.id,
    title: course.title,
    subjectId: course.subjectId,
    courseId: course.id,
    source: 'course',
    cards,
  });
  invalidateLearning(learner.id);
  scheduleSync();
  return { deckId, count: cards.length };
}
