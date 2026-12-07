import assert from 'node:assert/strict';

import { CourseSchema } from '@shared/contracts.ts';

import { GatewayError } from '../errors.ts';
import { assembleCourse, filterQuizQuestions, sanitizeLessonDraft, sanitizeOutline, sanitizeReview, scalePoints } from '../sanitize.ts';
import { sampleOutline, sampleQuestions } from './fakes.ts';

Deno.test('outline: clamps ages, dedupes tags, enforces lesson count and subject', () => {
  const o = sanitizeOutline({ ...sampleOutline(5), age_min: 1, age_max: 0, title: 'x' }, { lessonCount: 3, subjectId: 'sciences', fallbackTitle: 'volcans' });
  assert.equal(o.lessons.length, 3);
  assert.equal(o.subject_id, 'sciences');
  assert.equal(o.age_min, 3);
  assert.ok(o.age_max >= o.age_min);
  assert.deepEqual(o.tags, ['fractions', 'calcul']);
  assert.equal(o.title, 'Cours : volcans');
});

Deno.test('lesson draft: rejects empty content and clamps values', () => {
  assert.throws(() => sanitizeLessonDraft({ title: 't', content_markdown: ' ', key_points: [], duration_minutes: 5 }, 'L1'), GatewayError);
  const d = sanitizeLessonDraft({ title: '', content_markdown: 'Contenu suffisamment long pour une leçon.', key_points: ['a', 'a', ''], duration_minutes: 999 }, 'Titre prévu');
  assert.equal(d.title, 'Titre prévu');
  assert.deepEqual(d.key_points, ['a']);
  assert.equal(d.duration_minutes, 240);
});

Deno.test('quiz: drops invalid questions and fixes lesson indexes', () => {
  const q = filterQuizQuestions(sampleQuestions(), 2, 10);
  assert.equal(q.length, 3);
  assert.equal(q[2]?.lesson_index, null);
  assert.equal(filterQuizQuestions(sampleQuestions(), 2, 1).length, 1);
});

Deno.test('review: keeps only in-range corrections and removals', () => {
  const r = sanitizeReview(
    {
      approved: true,
      age_appropriate: true,
      factual_issues: [],
      pedagogy_notes: ['a', 'b', 'c', 'd', 'e', 'f'],
      corrected_lessons: [{ lesson_index: 0, content_markdown: 'Nouveau contenu corrigé assez long.' }, { lesson_index: 4, content_markdown: 'Hors limites mais long texte.' }],
      removed_question_indices: [2, 2, -1, 9],
    },
    2,
    3,
  );
  assert.deepEqual(r.corrected_lessons.map((c) => c.lesson_index), [0]);
  assert.deepEqual(r.removed_question_indices, [2]);
  assert.equal(r.pedagogy_notes.length, 5);
});

Deno.test('course assembly applies the review and passes the shared schema', () => {
  let n = 0;
  const course = assembleCourse({
    outline: sampleOutline(2),
    draft: {
      lessons: [
        { title: 'Un', content_markdown: 'Contenu de la leçon un, assez long.', key_points: ['k1'], duration_minutes: 10 },
        { title: 'Deux', content_markdown: 'Contenu de la leçon deux, assez long.', key_points: ['k2'], duration_minutes: 15 },
      ],
    },
    quiz: { questions: filterQuizQuestions(sampleQuestions(), 2, 10) },
    review: {
      approved: true,
      age_appropriate: true,
      factual_issues: [],
      pedagogy_notes: [],
      corrected_lessons: [{ lesson_index: 1, content_markdown: 'Version corrigée de la leçon deux.' }],
      removed_question_indices: [1],
    },
    learnerId: 'learner-1',
    locale: 'fr',
    makeId: () => `id-${++n}`,
    nowIso: '2026-12-07T10:00:00.000Z',
  });
  assert.ok(CourseSchema.safeParse(course).success);
  assert.equal(course.source, 'ai');
  assert.equal(course.ownerLearnerId, 'learner-1');
  assert.equal(course.lessons[1]?.content, 'Version corrigée de la leçon deux.');
  assert.equal(course.durationMinutes, 25);
  assert.equal(course.questions.length, 2);
  assert.equal(course.questions[0]?.lessonId, course.lessons[0]?.id);
  assert.equal(course.questions[1]?.lessonId, null);
  assert.throws(
    () =>
      assembleCourse({
        outline: sampleOutline(3),
        draft: { lessons: [] },
        quiz: { questions: [] },
        review: { approved: true, age_appropriate: true, factual_issues: [], pedagogy_notes: [], corrected_lessons: [], removed_question_indices: [] },
        learnerId: 'l',
        locale: 'fr',
        makeId: () => 'x',
        nowIso: '2026-12-07T10:00:00.000Z',
      }),
    GatewayError,
  );
});

Deno.test('exam points always total 20 with half-point precision', () => {
  for (const input of [[3, 5, 4, 8], [1, 1, 1], [0, -2, Number.NaN], [10, 10, 10, 10, 10, 10, 10], [1]]) {
    const out = scalePoints(input);
    assert.equal(out.length, input.length);
    assert.equal(out.reduce((a, b) => a + b, 0), 20, JSON.stringify({ input, out }));
    assert.ok(out.every((p) => p >= 0.5 && Number.isInteger(p * 2)), JSON.stringify(out));
  }
  assert.deepEqual(scalePoints([]), []);
});
