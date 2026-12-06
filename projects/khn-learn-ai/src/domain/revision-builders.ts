import type { Lesson, Question } from '@shared/contracts';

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

/** Flashcards generated on the device from the course questions (no AI). */
export function buildCardsFromQuestions(questions: Question[], labels: { true: string; false: string }): Array<{ front: string; back: string }> {
  return questions.map((q) => {
    const choices = q.type === 'single_choice' || q.type === 'multiple_choice' ? `\n\n${q.choices.map((c) => `• ${c}`).join('\n')}` : '';
    const answer = expectedAnswer(q, labels);
    const back = q.explanation.trim() ? `${answer}\n\n${q.explanation.trim()}` : answer;
    return { front: `${q.prompt}${choices}`.slice(0, 500), back: back.slice(0, 1000) };
  });
}
