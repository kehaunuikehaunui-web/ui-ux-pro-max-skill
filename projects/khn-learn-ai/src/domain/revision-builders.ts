import type { Lesson, Question } from '@shared/contracts';

import type { QuizResponse } from './quiz';

/** Text of the expected answer, as shown in corrections and flashcards. */
export function expectedAnswer(q: Question, labels: { true: string; false: string }): string {
  const a = q.answer;
  switch (a.kind) {
    case 'single_choice':
      return q.choices[a.index] ?? '';
    case 'multiple_choice':
      return a.indices.map((i) => q.choices[i]).filter(Boolean).join(' · ');
    case 'true_false':
      return a.value ? labels.true : labels.false;
    case 'short_text':
      return a.accepted[0] ?? '';
    case 'numeric':
      return a.tolerance ? `${a.value} (± ${a.tolerance})` : String(a.value);
  }
}

/** Text of what the learner answered (empty string when unanswered). */
export function responseText(q: Question, r: QuizResponse | undefined, labels: { true: string; false: string }): string {
  if (!r) return '';
  switch (r.kind) {
    case 'single_choice':
      return r.index === null ? '' : (q.choices[r.index] ?? '');
    case 'multiple_choice':
      return r.indices.map((i) => q.choices[i]).filter(Boolean).join(' · ');
    case 'true_false':
      return r.value === null ? '' : r.value ? labels.true : labels.false;
    case 'short_text':
    case 'numeric':
      return r.text.trim();
  }
}

/** Revision sheet generated on the device from the course's key points (no AI). */
export function buildSheetMarkdown(course: { title: string; summary: string; lessons: Lesson[] }, keyPointsLabel: string): string {
  const parts = [`# ${course.title}`, '', course.summary.trim()];
  for (const lesson of course.lessons) {
    parts.push('', `## ${lesson.title}`);
    if (lesson.keyPoints.length) {
      parts.push('', `**${keyPointsLabel}**`, '', ...lesson.keyPoints.map((k) => `- ${k}`));
    }
  }
  return parts.join('\n').trim();
}

/** Revision sheet made from an AI document summary (summary, key points, glossary). */
export function buildSummarySheetMarkdown(
  summary: { title: string; summary_markdown: string; key_points: string[]; glossary: { term: string; definition: string }[] },
  labels: { summary: string; keyPoints: string; glossary: string },
): string {
  const parts = [`# ${summary.title.trim()}`, '', `## ${labels.summary}`, '', summary.summary_markdown.trim()];
  const points = summary.key_points.map((k) => k.trim()).filter(Boolean);
  if (points.length) parts.push('', `## ${labels.keyPoints}`, '', ...points.map((k) => `- ${k}`));
  const terms = summary.glossary.filter((g) => g.term.trim() && g.definition.trim());
  if (terms.length) parts.push('', `## ${labels.glossary}`, '', ...terms.map((g) => `- **${g.term.trim()}** : ${g.definition.trim()}`));
  return parts.join('\n').trim();
}

/** Flashcards generated on the device from the course questions (no AI). */
export function buildCardsFromQuestions(questions: Question[], labels: { true: string; false: string }): { front: string; back: string }[] {
  return questions.map((q) => {
    const choices = q.type === 'single_choice' || q.type === 'multiple_choice' ? `\n\n${q.choices.map((c) => `• ${c}`).join('\n')}` : '';
    const answer = expectedAnswer(q, labels);
    const back = q.explanation.trim() ? `${answer}\n\n${q.explanation.trim()}` : answer;
    return { front: `${q.prompt}${choices}`.slice(0, 500), back: back.slice(0, 1000) };
  });
}
