import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/ui';
import type { ToolAccess } from '@/lib/assistants';
import { useSettings } from '@/stores/settings';

const MESSAGES = {
  disabled: 'errors.assistantDisabled',
  ai_disabled: 'errors.aiDisabledByParent',
  not_allowed: 'errors.assistantNotAllowed',
  feature_disabled: 'errors.featureNotAllowed',
} as const satisfies Record<Exclude<ToolAccess, 'ok' | 'guest'>, string>;

/** Explains why an AI tool is unavailable (server not configured, account, parent, admin, offline). */
export function AiAccessBanners({ access, online, configured, isGuest }: { access: ToolAccess; online: boolean; configured: boolean; isGuest: boolean }) {
  const { t } = useTranslation();
  if (!configured) return <Banner tone="warning" message={t('errors.notConfigured')} />;
  if (access === 'guest') {
    return (
      <Banner
        tone="info"
        icon="person-add-outline"
        message={t('errors.aiAccountRequired')}
        action={{ label: t('auth.createAccount'), onPress: () => useSettings.getState().setGuestMode(false) }}
      />
    );
  }
  return (
    <>
      {access !== 'ok' ? <Banner tone="warning" icon="lock-closed-outline" message={t(MESSAGES[access])} /> : null}
      {!online && !isGuest ? <Banner tone="warning" icon="cloud-offline-outline" message={t('errors.aiOffline')} /> : null}
    </>
  );
}
