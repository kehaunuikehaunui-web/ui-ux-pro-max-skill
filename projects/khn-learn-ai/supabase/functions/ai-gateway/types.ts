import type { AssistantId, Course, SchoolLevel } from '@shared/contracts.ts';

export type Effort = 'low' | 'medium' | 'high';
export type Locale = 'fr' | 'en';

export type AuthUser = { id: string };

export type ProfileInfo = {
  id: string;
  role: 'member' | 'moderator' | 'admin';
  locale: Locale;
};

export type LearnerInfo = {
  id: string;
  ownerId: string;
  kind: 'self' | 'child';
  birthYear: number;
  level: SchoolLevel;
  memoryEnabled: boolean;
  deleted: boolean;
};

export type ControlsInfo = {
  aiEnabled: boolean;
  allowedAssistants: string[];
  dailyAiMessages: number;
  courseGenerationEnabled: boolean;
  imageUploadEnabled: boolean;
};

export type AssistantConfig = {
  id: AssistantId;
  enabled: boolean;
  model: string;
  effort: Effort;
  dailyLimit: number;
};

export type UsageRow = {
  action: string;
  learnerId: string | null;
  assistantId: string | null;
  status: 'ok' | 'blocked' | 'refused' | 'error';
  inputTokens: number;
  outputTokens: number;
};

export type MemoryKind = 'strength' | 'difficulty' | 'preference' | 'goal' | 'note';
export type MemoryItem = { id: string; kind: MemoryKind; content: string };

export type ConversationInfo = { id: string; learnerId: string; assistantId: string; title: string };

export type AttachmentMeta = { kind: 'image' | 'pdf' | 'text'; name?: string; mediaType?: string };

export type HistoryMessage = { role: 'user' | 'assistant'; content: string; attachments: AttachmentMeta[] };

export type UsageLog = {
  ownerId: string;
  learnerId: string;
  action: string;
  assistantId: string | null;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  status: UsageRow['status'];
};

export type ModerationLog = {
  ownerId: string;
  learnerId: string;
  stage: 'input' | 'output';
  category: string;
  action: 'blocked' | 'replaced' | 'flagged';
  excerpt: string | null;
};

/** Data access used by the gateway (Supabase service role in production, in-memory fake in tests). */
export interface Store {
  getUser(token: string): Promise<AuthUser | null>;
  getProfile(userId: string): Promise<ProfileInfo | null>;
  getLearner(learnerId: string): Promise<LearnerInfo | null>;
  getControls(learnerId: string): Promise<ControlsInfo | null>;
  getAssistantConfig(id: AssistantId): Promise<AssistantConfig | null>;
  /** Usage rows of the whole account since `sinceIso` (quotas are computed from them). */
  listUsageSince(ownerId: string, sinceIso: string): Promise<UsageRow[]>;
  logUsage(row: UsageLog): Promise<void>;
  logModeration(row: ModerationLog): Promise<void>;
  listMemory(learnerId: string, limit: number): Promise<MemoryItem[]>;
  countMemory(learnerId: string): Promise<number>;
  insertMemory(learnerId: string, items: Array<{ kind: MemoryKind; content: string }>): Promise<void>;
  getConversation(id: string): Promise<ConversationInfo | null>;
  createConversation(input: { learnerId: string; assistantId: AssistantId; title: string }): Promise<ConversationInfo>;
  touchConversation(id: string): Promise<void>;
  /** Most recent messages, returned in chronological order. */
  listMessages(conversationId: string, limit: number): Promise<HistoryMessage[]>;
  insertMessage(input: {
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    attachments: AttachmentMeta[];
    moderated: boolean;
    model: string | null;
  }): Promise<string>;
  insertCourse(course: Course, owner: { ownerId: string; ownerLearnerId: string; locale: Locale }): Promise<void>;
}

/** Everything known about the caller once authentication and ownership checks passed. */
export type RequestContext = {
  requestId: string;
  user: AuthUser;
  profile: ProfileInfo;
  learner: LearnerInfo;
  age: number;
  isMinor: boolean;
  controls: ControlsInfo | null;
  locale: Locale;
  assistant: AssistantConfig;
  memory: MemoryItem[];
};

/** Lets background work (memory extraction) outlive the response when the runtime supports it. */
export type Background = (task: Promise<unknown>) => void;
