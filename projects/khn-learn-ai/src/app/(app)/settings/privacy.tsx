import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Screen, SectionHeader, Text, TextField } from '@/components/ui';
import { confirmAsync, notify } from '@/lib/dialogs';
import { useOnline } from '@/lib/network';
import { deleteMyAccount, exportMyData } from '@/services/account';
import { userMessage } from '@/services/errors';
import { useSession } from '@/stores/session';
import { spacing } from '@/theme/tokens';

export default function PrivacyScreen() {
  const { t } = useTranslation();
  const userId = useSession((s) => s.userId);
  const online = useOnline();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const keyword = t('settings.deleteKeyword');

  const onExport = async () => {
    setExporting(true);
    try {
      await exportMyData();
    } catch (error) {
      notify(userMessage(error, t));
    } finally {
      setExporting(false);
    }
  };

  const onDelete = async () => {
    if (!userId || typed.trim().toUpperCase() !== keyword) return;
    const ok = await confirmAsync({
      title: t('settings.deleteConfirmTitle'),
      message: t('settings.deleteConfirmMessage'),
      confirmLabel: t('settings.deleteAccount'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteMyAccount(userId);
      notify(t('settings.deleted'));
    } catch (error) {
      notify(userMessage(error, t));
      setDeleting(false);
    }
  };

  return (
    <Screen>
      <Text color="textSecondary">{t('settings.privacyText')}</Text>
      {!online ? <Banner tone="warning" icon="cloud-offline-outline" message={t('settings.onlineRequired')} /> : null}

      <SectionHeader title={t('settings.exportData')} />
      <Card>
        <View style={styles.group}>
          <Text color="textSecondary">{t('settings.exportText')}</Text>
          <Button label={t('settings.exportData')} icon="download-outline" variant="secondary" loading={exporting} disabled={!online} onPress={onExport} testID="privacy-export" />
        </View>
      </Card>

      <SectionHeader title={t('settings.deleteAccount')} />
      <Card>
        <View style={styles.group}>
          <Text color="textSecondary">{t('settings.deleteText')}</Text>
          <TextField label={t('settings.deleteTypeHint', { word: keyword })} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} testID="privacy-delete-confirm" />
          <Button
            label={t('settings.deleteAccount')}
            icon="trash-outline"
            variant="danger"
            loading={deleting}
            disabled={!online || typed.trim().toUpperCase() !== keyword}
            onPress={onDelete}
            testID="privacy-delete"
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
});
