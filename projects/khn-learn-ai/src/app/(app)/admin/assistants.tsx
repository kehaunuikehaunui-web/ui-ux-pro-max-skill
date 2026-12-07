import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AdminUnavailable } from '@/components/admin/AdminUnavailable';
import { Banner, Button, Card, Chip, IconBadge, SegmentedControl, Screen, Skeleton, Text, TextField, ToggleRow } from '@/components/ui';
import { ASSISTANT_MODELS, EFFORTS, isKnownModel, parseDailyLimit, type AssistantModel, type Effort } from '@/domain/admin';
import { useAdminAccess, useAdminMutation, useAssistantConfigs } from '@/hooks/admin';
import { ASSISTANT_META } from '@/lib/assistants';
import { qk } from '@/lib/query';
import { updateAssistantConfig, type AssistantConfig } from '@/services/admin';
import { userMessage } from '@/services/errors';
import { radii, spacing } from '@/theme/tokens';

const MODEL_KEY = { 'claude-opus-5-5': 'opus', 'claude-sonnet-5-5': 'sonnet', 'claude-haiku-5-5': 'haiku' } as const satisfies Record<AssistantModel, string>;

export default function AdminAssistantsScreen() {
  const { t } = useTranslation();
  const access = useAdminAccess('assistants');
  const configs = useAssistantConfigs(access.ready);

  if (!access.ready) return <AdminUnavailable allowed={access.allowed} online={access.online} />;

  return (
    <Screen>
      <Text color="textSecondary">{t('admin.assistantsHint')}</Text>
      {configs.error ? <Banner tone="danger" message={userMessage(configs.error, t)} /> : null}
      {configs.isLoading ? (
        <Skeleton height={320} radius={radii.lg} />
      ) : (
        (configs.data ?? []).map((c) => <AssistantCard key={c.id} config={c} />)
      )}
    </Screen>
  );
}

/** One assistant: edits are kept locally until saved; "dirty" compares them with the stored values. */
function AssistantCard({ config }: { config: AssistantConfig }) {
  const { t } = useTranslation();
  const meta = ASSISTANT_META[config.id];
  const [enabled, setEnabled] = useState(config.enabled);
  const [model, setModel] = useState(config.model);
  const [effort, setEffort] = useState<Effort>(config.effort);
  const [limit, setLimit] = useState(String(config.dailyLimit));
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const mutation = useAdminMutation(
    (patch: { enabled: boolean; model: string; effort: Effort; dailyLimit: number }) => updateAssistantConfig(config.id, patch),
    ['assistants'],
    [qk.assistantsStatus],
  );

  const parsedLimit = parseDailyLimit(limit);
  const dirty = enabled !== config.enabled || model !== config.model || effort !== config.effort || parsedLimit !== config.dailyLimit;
  const models: string[] = isKnownModel(config.model) ? [...ASSISTANT_MODELS] : [...ASSISTANT_MODELS, config.model];

  const save = () => {
    if (parsedLimit === null || !dirty) return;
    setNotice(null);
    mutation.mutate(
      { enabled, model, effort, dailyLimit: parsedLimit },
      {
        onSuccess: () => setNotice({ tone: 'success', message: t('admin.saved') }),
        onError: (e) => setNotice({ tone: 'danger', message: userMessage(e, t) }),
      },
    );
  };

  return (
    <Card testID={`admin-assistant-${config.id}`}>
      <View style={styles.header}>
        <IconBadge icon={meta.icon} tone={meta.tone} size={40} />
        <View style={styles.flex}>
          <Text variant="bodyStrong">{t(`assistants.${config.id}.name`)}</Text>
          {dirty ? (
            <Text variant="caption" color="textSecondary">
              {t('admin.unsaved')}
            </Text>
          ) : null}
        </View>
      </View>

      <ToggleRow label={t('admin.enabled')} value={enabled} onValueChange={setEnabled} testID={`admin-assistant-${config.id}-enabled`} />

      <Text variant="callout" style={styles.label}>
        {t('admin.model')}
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {models.map((m) => (
          <Chip key={m} label={isKnownModel(m) ? t(`admin.models.${MODEL_KEY[m]}`) : t('admin.models.custom', { model: m })} role="radio" selected={model === m} onPress={() => setModel(m)} />
        ))}
      </View>

      <Text variant="callout" style={styles.label}>
        {t('admin.effort')}
      </Text>
      <SegmentedControl
        accessibilityLabel={t('admin.effort')}
        options={EFFORTS.map((e) => ({ value: e, label: t(`admin.effortLevels.${e}`) }))}
        value={effort}
        onChange={setEffort}
      />
      <Text variant="caption" color="textSecondary" style={styles.hint}>
        {t('admin.effortHint')}
      </Text>

      <TextField
        label={t('admin.dailyLimit')}
        value={limit}
        onChangeText={setLimit}
        keyboardType="number-pad"
        maxLength={4}
        error={parsedLimit === null ? t('admin.dailyLimitInvalid') : null}
        helper={t('admin.dailyLimitHelper')}
        testID={`admin-assistant-${config.id}-limit`}
      />

      {notice ? <Banner tone={notice.tone} message={notice.message} /> : null}
      <Button
        label={t('common.save')}
        icon="save-outline"
        disabled={!dirty || parsedLimit === null}
        loading={mutation.isPending}
        onPress={save}
        style={styles.save}
        testID={`admin-assistant-${config.id}-save`}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  label: { marginTop: spacing.md, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { marginTop: spacing.xs, marginBottom: spacing.md },
  save: { marginTop: spacing.md },
});
