import type { AssistantId } from '@shared/contracts';

import { toolAccess, uploadsAllowed, type ToolFeature } from '@/lib/assistants';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';

import { useAssistantsStatus, useControls } from './queries';

/** Whether an AI tool can be used now, and why not (drives banners and disabled buttons). */
export function useToolAccess(assistants: AssistantId[], feature?: ToolFeature) {
  const { learner, isGuest, isChildMode } = useAppSession();
  const online = useOnline();
  const controls = useControls(isChildMode ? (learner?.id ?? null) : null);
  const status = useAssistantsStatus(!isGuest && online && isBackendConfigured);
  const access = toolAccess({ assistants, feature, isGuest, isChild: isChildMode, controls: controls.data, status: status.data });
  return {
    access,
    online,
    isGuest,
    configured: isBackendConfigured,
    /** True when sending would certainly fail: the UI disables the action. */
    blocked: !isBackendConfigured || !online || access !== 'ok',
    canUpload: uploadsAllowed(isChildMode, controls.data),
  };
}
