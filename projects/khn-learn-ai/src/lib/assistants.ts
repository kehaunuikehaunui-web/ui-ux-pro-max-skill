import type { AssistantId } from '@shared/contracts';

import type { IconName } from '@/components/ui';
import type { ParentalControls } from '@/db/types';
import type { ToneKey } from '@/theme/themes';

/** Visual identity of each assistant (names and descriptions live in i18n). */
export const ASSISTANT_META: Record<AssistantId, { icon: IconName; tone: ToneKey }> = {
  teacher: { icon: 'school-outline', tone: 'indigo' },
  math: { icon: 'calculator-outline', tone: 'amber' },
  language: { icon: 'language-outline', tone: 'blue' },
  science: { icon: 'flask-outline', tone: 'teal' },
  coding: { icon: 'code-slash-outline', tone: 'slate' },
  exam: { icon: 'ribbon-outline', tone: 'orange' },
  creator: { icon: 'sparkles-outline', tone: 'violet' },
  voice: { icon: 'mic-outline', tone: 'rose' },
};

export type AssistantAccess = 'ok' | 'guest' | 'disabled' | 'ai_disabled' | 'not_allowed';
export type ToolAccess = AssistantAccess | 'feature_disabled';
/** Parental switches that apply to a whole feature rather than to one assistant. */
export type ToolFeature = 'course' | 'upload';

/**
 * Mirrors the gateway's checks so the app can explain *before* sending why a
 * tool is unavailable. The server remains the authority (fail-closed).
 */
export function toolAccess(input: {
  /** Assistants that run the tool (course creation: the agents involved). */
  assistants: AssistantId[];
  feature?: ToolFeature;
  isGuest: boolean;
  isChild: boolean;
  controls: ParentalControls | null | undefined;
  /** `assistants_config.enabled` per assistant; missing when unknown (offline). */
  status?: Partial<Record<string, boolean>>;
}): ToolAccess {
  if (input.isGuest) return 'guest';
  if (input.assistants.some((id) => input.status?.[id] === false)) return 'disabled';
  if (input.isChild) {
    const c = input.controls;
    if (!c || !c.aiEnabled) return 'ai_disabled';
    if (input.feature === 'course') {
      // Course agents are governed by their own switch, not by the assistant allow-list.
      if (!c.courseGenerationEnabled) return 'feature_disabled';
    } else if (!input.assistants.every((id) => c.allowedAssistants.includes(id))) {
      return 'not_allowed';
    }
    if (input.feature === 'upload' && !c.imageUploadEnabled) return 'feature_disabled';
  }
  return 'ok';
}

export function assistantAccess(input: {
  id: AssistantId;
  isGuest: boolean;
  isChild: boolean;
  controls: ParentalControls | null | undefined;
  /** From `assistants_config`; undefined when unknown (offline). */
  enabledOnServer?: boolean;
}): AssistantAccess {
  return toolAccess({
    assistants: [input.id],
    isGuest: input.isGuest,
    isChild: input.isChild,
    controls: input.controls,
    status: input.enabledOnServer === undefined ? undefined : { [input.id]: input.enabledOnServer },
  }) as AssistantAccess;
}

/** True when a child profile may attach files (images, PDF, text). */
export function uploadsAllowed(isChild: boolean, controls: ParentalControls | null | undefined): boolean {
  return !isChild || !!controls?.imageUploadEnabled;
}
