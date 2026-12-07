import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Banner, EmptyState, Screen } from '@/components/ui';
import { isBackendConfigured } from '@/lib/env';

/** Shown instead of an admin screen the account cannot use right now (the database enforces the same rules). */
export function AdminUnavailable({ allowed, online }: { allowed: boolean; online: boolean }) {
  const { t } = useTranslation();
  return (
    <Screen>
      {!isBackendConfigured ? (
        <Banner tone="warning" message={t('errors.notConfigured')} />
      ) : !allowed ? (
        <EmptyState icon="lock-closed-outline" title={t('admin.accessDenied')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      ) : !online ? (
        <EmptyState icon="cloud-offline-outline" title={t('admin.onlineRequired')} />
      ) : null}
    </Screen>
  );
}
