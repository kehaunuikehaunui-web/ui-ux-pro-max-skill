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

/**
 * Mirrors the gateway's checks so the app can explain *before* sending why an
 * assistant is unavailable. The server remains the authority (fail-closed).
 */
export function assistantAccess(input: {
  id: AssistantId;
  isGuest: boolean;
  isChild: boolean;
  controls: ParentalControls | null | undefined;
  /** From `assistants_config`; undefined when unknown (offline). */
  enabledOnServer?: boolean;
}): AssistantAccess {
  if (input.isGuest) return 'guest';
  if (input.enabledOnServer === false) return 'disabled';
  if (input.isChild) {
    if (!input.controls || !input.controls.aiEnabled) return 'ai_disabled';
    if (!input.controls.allowedAssistants.includes(input.id)) return 'not_allowed';
  }
  return 'ok';
}

/** True when a child profile may attach files (images, PDF, text). */
export function uploadsAllowed(isChild: boolean, controls: ParentalControls | null | undefined): boolean {
  return !isChild || !!controls?.imageUploadEnabled;
}
