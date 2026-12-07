/**
 * In-memory fakes for the gateway tests: a Store with the same contract as
 * Supabase and an Llm whose answers are chosen per output schema. Nothing here
 * calls the network.
 */
import {
  CorrectionOutputSchema,
  type Course,
  type CourseOutline,
  CourseOutlineSchema,
  ExamCorrectionOutputSchema,
  ExamOutputSchema,
  FlashcardsOutputSchema,
  LessonDraftSchema,
  QuizOutputSchema,
  ReviewOutputSchema,
  SheetOutputSchema,
  SummaryOutputSchema,
  TranslationOutputSchema,
} from '@shared/contracts.ts';

import type { GatewayDeps } from '../context.ts';
import { createHandler } from '../handler.ts';
import type { Llm, StreamCall, StructuredCall } from '../llm.ts';
import { MemoryExtractionSchema } from '../memory.ts';
import { ModerationSchema } from '../moderation.ts';
import type {
  AssistantConfig,
  AttachmentMeta,
  ControlsInfo,
  ConversationInfo,
  LearnerInfo,
  MemoryItem,
  ModerationLog,
  ProfileInfo,
  Store,
  UsageLog,
  UsageRow,
} from '../types.ts';

export const OWNER = '11111111-1111-4111-8111-111111111111';
export const OTHER_OWNER = '22222222-2222-4222-8222-222222222222';
export const ADULT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const CHILD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const STRANGER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const TOKEN = 'valid-token';
export const NOW = new Date('2026-12-07T10:00:00Z');

export class FakeStore implements Store {
  profiles = new Map<string, ProfileInfo>([[OWNER, { id: OWNER, role: 'member', locale: 'fr' }]]);
  learners = new Map<string, LearnerInfo>([
    [ADULT, { id: ADULT, ownerId: OWNER, kind: 'self', birthYear: 1990, level: 'adulte', memoryEnabled: true, deleted: false }],
    [CHILD, { id: CHILD, ownerId: OWNER, kind: 'child', birthYear: 2016, level: 'primaire', memoryEnabled: true, deleted: false }],
    [STRANGER, { id: STRANGER, ownerId: OTHER_OWNER, kind: 'self', birthYear: 1985, level: 'adulte', memoryEnabled: false, deleted: false }],
  ]);
  controls = new Map<string, ControlsInfo>([
    [
      CHILD,
      {
        aiEnabled: true,
        allowedAssistants: ['teacher', 'math', 'language', 'science', 'coding', 'exam', 'voice'],
        dailyAiMessages: 30,
        courseGenerationEnabled: true,
        imageUploadEnabled: false,
      },
    ],
  ]);
  assistants = new Map<string, AssistantConfig>();
  usage: Array<UsageLog & { createdAt: string }> = [];
  moderation: ModerationLog[] = [];
  memory: Array<MemoryItem & { learnerId: string }> = [];
  conversations: ConversationInfo[] = [];
  messages: Array<{ id: string; conversationId: string; role: 'user' | 'assistant'; content: string; attachments: AttachmentMeta[]; moderated: boolean; model: string | null }> = [];
  courses: Array<{ course: Course; ownerId: string; ownerLearnerId: string; locale: string }> = [];

  getUser(token: string) {
    return Promise.resolve(token === TOKEN ? { id: OWNER } : null);
  }
  getProfile(userId: string) {
    return Promise.resolve(this.profiles.get(userId) ?? null);
  }
  getLearner(id: string) {
    return Promise.resolve(this.learners.get(id) ?? null);
  }
  getControls(id: string) {
    return Promise.resolve(this.controls.get(id) ?? null);
  }
  getAssistantConfig(id: AssistantConfig['id']) {
    return Promise.resolve(this.assistants.get(id) ?? null);
  }
  listUsageSince(ownerId: string, sinceIso: string): Promise<UsageRow[]> {
    return Promise.resolve(
      this.usage
        .filter((u) => u.ownerId === ownerId && u.createdAt >= sinceIso)
        .map((u) => ({ action: u.action, learnerId: u.learnerId, assistantId: u.assistantId, status: u.status, inputTokens: u.inputTokens, outputTokens: u.outputTokens })),
    );
  }
  logUsage(row: UsageLog) {
    this.usage.push({ ...row, createdAt: NOW.toISOString() });
    return Promise.resolve();
  }
  logModeration(row: ModerationLog) {
    this.moderation.push(row);
    return Promise.resolve();
  }
  listMemory(learnerId: string, limit: number) {
    return Promise.resolve(this.memory.filter((m) => m.learnerId === learnerId).slice(0, limit));
  }
  countMemory(learnerId: string) {
    return Promise.resolve(this.memory.filter((m) => m.learnerId === learnerId).length);
  }
  insertMemory(learnerId: string, items: Array<{ kind: MemoryItem['kind']; content: string }>) {
    for (const i of items) this.memory.push({ id: crypto.randomUUID(), learnerId, ...i });
    return Promise.resolve();
  }
  getConversation(id: string) {
    return Promise.resolve(this.conversations.find((c) => c.id === id) ?? null);
  }
  createConversation(input: { learnerId: string; assistantId: string; title: string }) {
    const c = { id: crypto.randomUUID(), ...input };
    this.conversations.push(c);
    return Promise.resolve(c);
  }
  touchConversation() {
    return Promise.resolve();
  }
  listMessages(conversationId: string, limit: number) {
    return Promise.resolve(
      this.messages
        .filter((m) => m.conversationId === conversationId)
        .slice(-limit)
        .map((m) => ({ role: m.role, content: m.content, attachments: m.attachments })),
    );
  }
  insertMessage(input: { conversationId: string; role: 'user' | 'assistant'; content: string; attachments: AttachmentMeta[]; moderated: boolean; model: string | null }) {
    const id = crypto.randomUUID();
    this.messages.push({ id, ...input });
    return Promise.resolve(id);
  }
  insertCourse(course: Course, owner: { ownerId: string; ownerLearnerId: string; locale: string }) {
    this.courses.push({ course, ...owner });
    return Promise.resolve();
  }
}

// ---------------------------------------------------------------------------
// Fake model
// ---------------------------------------------------------------------------

export const sampleOutline = (lessons = 2): CourseOutline => ({
  title: 'Les fractions au quotidien',
  summary: 'Comprendre, comparer et additionner des fractions simples.',
  subject_id: 'maths',
  level: 'primaire',
  age_min: 8,
  age_max: 11,
  tags: ['Fractions', 'calcul', 'fractions'],
  lessons: Array.from({ length: lessons }, (_, i) => ({ title: `Leçon ${i + 1}`, objective: 'Objectif', outline: ['Point A', 'Point B'] })),
});

const lessonText = (n: number) => `## Introduction\nUne fraction partage un tout en parts égales (leçon ${n}).\n\n**À retenir** : le dénominateur compte les parts.`;

export const sampleQuestions = () => [
  { type: 'single_choice' as const, prompt: 'Combien vaut 1/2 + 1/2 ?', choices: ['1', '2', '1/4'], correct_indices: [0], correct_bool: null, accepted_answers: [], strict_spelling: false, numeric_value: null, tolerance: null, explanation: 'Deux moitiés font un tout.', difficulty: 1, lesson_index: 0 },
  { type: 'true_false' as const, prompt: '1/4 est plus grand que 1/2.', choices: [], correct_indices: [], correct_bool: false, accepted_answers: [], strict_spelling: false, numeric_value: null, tolerance: null, explanation: 'Plus de parts = parts plus petites.', difficulty: 1, lesson_index: 1 },
  { type: 'numeric' as const, prompt: 'Combien de quarts dans 1 ?', choices: [], correct_indices: [], correct_bool: null, accepted_answers: [], strict_spelling: false, numeric_value: 4, tolerance: 0, explanation: '4 × 1/4 = 1.', difficulty: 2, lesson_index: 7 },
  { type: 'single_choice' as const, prompt: 'Question invalide', choices: ['seul choix'], correct_indices: [3], correct_bool: null, accepted_answers: [], strict_spelling: false, numeric_value: null, tolerance: null, explanation: '', difficulty: 2, lesson_index: 0 },
];

export type FakeLlmOptions = {
  /** Moderation verdict for a given text (default: allow). */
  moderate?: (text: string, stage: 'input' | 'output') => { verdict: 'allow' | 'block'; category: string; reason: string };
  chatText?: string;
  chatStop?: string;
  review?: Partial<{ approved: boolean; age_appropriate: boolean }>;
};

export class FakeLlm implements Llm {
  structuredCalls: Array<StructuredCall<unknown>> = [];
  streamCalls: StreamCall[] = [];
  constructor(private readonly opts: FakeLlmOptions = {}) {}

  structured<T>(call: StructuredCall<T>) {
    this.structuredCalls.push(call as StructuredCall<unknown>);
    const usage = { inputTokens: 100, outputTokens: 50 };
    const s = call.schema as unknown;
    const text = typeof call.content === 'string' ? call.content : call.content.map((p) => (p.type === 'text' ? p.text : '')).join('');
    let data: unknown;
    if (s === ModerationSchema) {
      const stage = call.system.includes('generated by the AI tutor') ? 'output' : 'input';
      data = this.opts.moderate?.(text, stage) ?? { verdict: 'allow', category: 'none', reason: '' };
      return Promise.resolve({ data: data as T, usage: { inputTokens: 10, outputTokens: 5 }, model: 'claude-haiku-5-5' });
    }
    if (s === MemoryExtractionSchema) data = { items: [{ kind: 'difficulty', content: 'A du mal avec les fractions' }] };
    else if (s === CourseOutlineSchema) data = sampleOutline(Number(/exactly (\d+)/.exec(text)?.[1] ?? 2));
    else if (s === LessonDraftSchema) data = { title: 'Leçon écrite', content_markdown: lessonText(1), key_points: ['Point clé'], duration_minutes: 12 };
    else if (s === QuizOutputSchema) data = { questions: sampleQuestions() };
    else if (s === ReviewOutputSchema) {
      data = {
        approved: this.opts.review?.approved ?? true,
        age_appropriate: this.opts.review?.age_appropriate ?? true,
        factual_issues: [],
        pedagogy_notes: ['Bien progressif'],
        corrected_lessons: [{ lesson_index: 1, content_markdown: '## Corrigé\nLe texte corrigé de la leçon 2 par le relecteur.' }, { lesson_index: 9, content_markdown: 'hors limites' }],
        removed_question_indices: [1, 1, 42],
      };
    } else if (s === SheetOutputSchema) data = { title: 'Fiche', content_markdown: '## Définitions\nUne fraction représente un partage.' };
    else if (s === FlashcardsOutputSchema) data = { cards: [{ front: '1/2', back: 'une moitié' }, { front: '1/2', back: 'doublon' }, { front: '', back: 'vide' }] };
    else if (s === ExamOutputSchema) {
      data = {
        title: 'Examen blanc',
        instructions: 'Calculatrice interdite.',
        questions: sampleQuestions().slice(0, 3).map((q, i) => ({ ...q, lesson_index: null, points: [3, 5, 4][i] ?? 1 })).concat(
          [{ ...sampleQuestions()[0]!, prompt: 'Combien vaut 2/2 ?', lesson_index: null, points: 8 }],
        ),
      };
    } else if (s === ExamCorrectionOutputSchema) data = { items: [{ question_index: 0, feedback: 'Bien.' }, { question_index: 5, feedback: 'hors limites' }], overall_feedback: 'Bon travail.', advice: ['Revoir les fractions'] };
    else if (s === SummaryOutputSchema) data = { title: 'Résumé', summary_markdown: 'Le document parle des fractions.', key_points: ['A'], glossary: [{ term: 'fraction', definition: 'partage' }] };
    else if (s === TranslationOutputSchema) data = { detected_source_language: 'EN', translation: 'Bonjour le monde', notes: ['Salutation'], vocabulary: [{ source: 'hello', target: 'bonjour', note: '' }] };
    else if (s === CorrectionOutputSchema) data = { is_correct: true, explanation_markdown: 'Juste.', tip: 'Continue.' };
    else throw new Error('FakeLlm: unknown schema');
    return Promise.resolve({ data: data as T, usage, model: call.model });
  }

  async stream(call: StreamCall) {
    this.streamCalls.push(call);
    const text = this.opts.chatText ?? 'Bonjour ! Une fraction est un partage.';
    for (const part of text.match(/.{1,8}/gs) ?? []) {
      call.onText(part);
      await Promise.resolve();
    }
    return { text, stopReason: this.opts.chatStop ?? 'end_turn', usage: { inputTokens: 300, outputTokens: 40 }, model: call.model };
  }
}

export function makeDeps(overrides: { store?: FakeStore; llm?: Llm | null; ownerDailyRequests?: number } = {}) {
  const store = overrides.store ?? new FakeStore();
  const llm = overrides.llm === undefined ? new FakeLlm() : overrides.llm;
  const background: Promise<unknown>[] = [];
  const deps: GatewayDeps = {
    store,
    llm,
    config: { signingSecret: 'test-secret', ownerDailyRequests: overrides.ownerDailyRequests ?? 200, ownerDailyTokens: 2_000_000, utilityModel: 'claude-haiku-5-5' },
    background: (task) => {
      background.push(task);
    },
    now: () => NOW,
  };
  return { deps, store, llm, background, handler: createHandler(deps) };
}

export function post(body: unknown, token: string | null = TOKEN): Request {
  return new Request('http://localhost/ai-gateway', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}
