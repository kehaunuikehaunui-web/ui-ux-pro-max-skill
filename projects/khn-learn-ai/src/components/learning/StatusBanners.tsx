import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/ui';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';
import { useSettings } from '@/stores/settings';

/** Child mode, guest mode and offline notices (shown at the top of main screens). */
export function StatusBanners() {
  const { t } = useTranslation();
  const { isChildMode, isGuest, learner } = useAppSession();
  const online = useOnline();
  return (
    <>
      {isChildMode && learner ? <Banner tone="info" icon="happy-outline" message={t('parental.childModeBanner', { name: learner.displayName })} /> : null}
      {isGuest ? (
        <Banner
          tone="info"
          icon="phone-portrait-outline"
          message={t('offline.guestBanner')}
          action={isBackendConfigured ? { label: t('auth.createAccount'), onPress: () => useSettings.getState().setGuestMode(false) } : undefined}
        />
      ) : null}
      {!online && !isGuest ? <Banner tone="warning" icon="cloud-offline-outline" message={t('offline.banner')} /> : null}
    </>
  );
}
