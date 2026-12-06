import { ASSISTANT_IDS, type AssistantId } from '@shared/contracts';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Avatar, Banner, Button, Card, Chip, EmptyState, ListItem, Screen, SectionHeader, Skeleton, Text, ToggleRow } from '@/components/ui';
import { getDb } from '@/db/client';
import { updateLearnerLocal } from '@/db/people';
import type { ParentalControls } from '@/db/types';
import { ageFromBirthYear } from '@/domain/age';
import { useAttempts, useControls, useUsageToday, useXpOverview } from '@/hooks/queries';
import { confirmAsync, notify } from '@/lib/dialogs';
import { useOnline } from '@/lib/network';
import { qk, queryClient } from '@/lib/query';
import { useAppSession } from '@/providers/SessionProvider';
import { userMessage } from '@/services/errors';
import { deleteChildProfile, fetchParentalControls, listConversations, saveParentalControls } from '@/services/family';
import { scheduleSync } from '@/services/sync';
import { radii, spacing } from '@/theme/tokens';

const MESSAGE_LIMITS = [10, 20, 30, 50, 100];
const MINUTE_LIMITS: Array<number | null> = [null, 15, 30, 45, 60, 90, 120];

export default function ParentalScreen() {
  const { learnerId } = useLocalSearchParams<{ learnerId: string }>();
  const { t, i18n } = useTranslation();
  const { learners, isChildMode } = useAppSession();
  const online = useOnline();
  const child = learners.find((l) => l.id === learnerId && l.kind === 'child') ?? null;
  const local = useControls(child ? learnerId : null);
  const remote = useQuery({
    queryKey: ['controls-remote', learnerId],
    queryFn: () => fetchParentalControls(learnerId),
    enabled: online && !!child && !isChildMode,
  });
  const usage = useUsageToday(learnerId);
  const xp = useXpOverview(learnerId);
  const attempts = useAttempts(learnerId);
  const conversations = useQuery({
    queryKey: qk.conversations(learnerId),
    queryFn: () => listConversations(learnerId),
    enabled: online && !!child && !isChildMode,
  });
  const [draft, setDraft] = useState<ParentalControls | null>(null);
  const [memoryDraft, setMemoryDraft] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (isChildMode) {
    return (
      <Screen>
        <Banner tone="warning" icon="lock-closed-outline" message={t('learners.parentPinRequired')} />
      </Screen>
    );
  }
  if (!child) {
    return (
      <Screen>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </Screen>
    );
  }

  const base = remote.data ?? local.data ?? null;
  const value = draft ?? base;
  const memoryEnabled = memoryDraft ?? child.memoryEnabled;
  const dirty = draft !== null || (memoryDraft !== null && memoryDraft !== child.memoryEnabled);
  const update = (patch: Partial<ParentalControls>) => value && setDraft({ ...value, ...patch });
  const messageOptions = value && !MESSAGE_LIMITS.includes(value.dailyAiMessages) ? [...MESSAGE_LIMITS, value.dailyAiMessages].sort((a, b) => a - b) : MESSAGE_LIMITS;

  const toggleAssistant = (id: AssistantId) => {
    if (!value) return;
    const set = new Set(value.allowedAssistants);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    update({ allowedAssistants: ASSISTANT_IDS.filter((a) => set.has(a)) });
  };

  const save = async () => {
    if (!value) return;
    setSaving(true);
    try {
      if (draft) await saveParentalControls(draft);
      if (memoryDraft !== null && memoryDraft !== child.memoryEnabled) {
        await updateLearnerLocal(getDb(), child.id, { memoryEnabled: memoryDraft });
        await queryClient.invalidateQueries({ queryKey: ['learners'] });
        scheduleSync(500);
      }
      setDraft(null);
      setMemoryDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['controls-remote', learnerId] });
      notify(t('parental.saved'));
    } catch (error) {
      notify(userMessage(error, t));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAsync({
      title: t('learners.deleteChildConfirm'),
      confirmLabel: t('learners.deleteChild'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteChildProfile(child.id);
      notify(t('learners.deleted'));
      router.back();
    } catch (error) {
      notify(userMessage(error, t));
      setDeleting(false);
    }
  };

  const recent = (attempts.data ?? []).slice(0, 5);
  const usedMinutes = Math.round((usage.data ?? 0) / 60);

  return (
    <Screen
      footer={
        <Button label={t('common.save')} size="lg" fullWidth loading={saving} disabled={!online || !dirty || !value} onPress={save} testID="parental-save" />
      }
    >
      <View style={styles.header}>
        <Avatar name={child.displayName} tone={child.avatarTone} size={56} />
        <View style={styles.flex}>
          <Text variant="title2" accessibilityRole="header" numberOfLines={1}>
            {child.displayName}
          </Text>
          <Text variant="caption" color="textSecondary">
            {t(`levels.${child.level}`)}
            {child.birthYear > 0 ? ` · ${t('learners.age', { count: ageFromBirthYear(child.birthYear) })}` : ''}
          </Text>
        </View>
      </View>
      <Text color="textSecondary">{t('parental.subtitle')}</Text>
      <Banner tone="info" icon="shield-checkmark-outline" message={t('parental.safetyNote')} />
      {!online ? <Banner tone="warning" icon="cloud-offline-outline" message={t('parental.onlineRequired')} /> : null}

      {!value ? (
        <Skeleton height={240} radius={radii.lg} />
      ) : (
        <>
          <SectionHeader title={t('assistants.title')} />
          <Card>
            <View style={styles.group}>
              <ToggleRow label={t('parental.aiEnabled')} value={value.aiEnabled} onValueChange={(v) => update({ aiEnabled: v })} testID="parental-ai" />
              {value.aiEnabled ? (
                <>
                  <Text variant="callout">{t('parental.allowedAssistants')}</Text>
                  <View style={styles.chips}>
                    {ASSISTANT_IDS.map((id) => (
                      <Chip
                        key={id}
                        label={t(`assistants.${id}.name`)}
                        role="checkbox"
                        selected={value.allowedAssistants.includes(id)}
                        onPress={() => toggleAssistant(id)}
                      />
                    ))}
                  </View>
                  <Text variant="callout">{t('parental.dailyLimit')}</Text>
                  <View style={styles.chips}>
                    {messageOptions.map((n) => (
                      <Chip key={n} label={String(n)} role="radio" selected={value.dailyAiMessages === n} onPress={() => update({ dailyAiMessages: n })} />
                    ))}
                  </View>
                  <ToggleRow label={t('parental.imageUpload')} value={value.imageUploadEnabled} onValueChange={(v) => update({ imageUploadEnabled: v })} />
                  <ToggleRow label={t('parental.courseGeneration')} value={value.courseGenerationEnabled} onValueChange={(v) => update({ courseGenerationEnabled: v })} />
                </>
              ) : null}
              <ToggleRow label={t('parental.memoryEnabled')} description={t('parental.memoryHint')} value={memoryEnabled} onValueChange={setMemoryDraft} />
            </View>
          </Card>

          <SectionHeader title={t('parental.dailyMinutes')} />
          <Card>
            <View style={styles.group}>
              <View style={styles.chips}>
                {MINUTE_LIMITS.map((m) => (
                  <Chip
                    key={m ?? 'none'}
                    label={m === null ? t('parental.noLimit') : t('common.minutes', { count: m })}
                    role="radio"
                    selected={value.dailyMinutesLimit === m}
                    onPress={() => update({ dailyMinutesLimit: m })}
                  />
                ))}
              </View>
              <Text variant="caption" color="textSecondary">
                {t('parental.dailyMinutesHint')}
              </Text>
            </View>
          </Card>
        </>
      )}

      <SectionHeader title={t('parental.activity', { name: child.displayName })} />
      <Card>
        <View style={styles.group}>
          <Text>{t('parental.usageToday', { minutes: usedMinutes })}</Text>
          <Text color="textSecondary">{t('profile.xpTotal', { xp: xp.data?.total ?? 0 })}</Text>
        </View>
      </Card>
      {recent.length ? (
        <Card padding="none">
          {recent.map((a) => (
            <ListItem
              key={a.id}
              title={a.title ?? t('quiz.title')}
              subtitle={`${new Date(a.completedAt).toLocaleDateString(i18n.language)} · ${a.percent} %`}
              icon={a.mode === 'exam' ? 'timer-outline' : 'help-circle-outline'}
              tone={a.mode === 'exam' ? 'orange' : 'teal'}
            />
          ))}
        </Card>
      ) : null}

      <SectionHeader title={t('parental.conversations')} />
      {!online ? (
        <Text color="textSecondary">{t('settings.onlineRequired')}</Text>
      ) : conversations.isPending ? (
        <Skeleton height={56} />
      ) : (conversations.data ?? []).length === 0 ? (
        <Text color="textSecondary">{t('parental.noConversations')}</Text>
      ) : (
        <Card padding="none">
          {(conversations.data ?? []).map((c) => (
            <ListItem
              key={c.id}
              title={c.title}
              subtitle={`${t(`assistants.${c.assistantId}.name`)} · ${new Date(c.updatedAt).toLocaleDateString(i18n.language)}`}
              icon="chatbubbles-outline"
              tone="indigo"
            />
          ))}
        </Card>
      )}

      <SectionHeader title={t('parental.title')} />
      <Card padding="none">
        <ListItem title={t('parental.changePin')} icon="keypad-outline" tone="slate" onPress={() => router.push({ pathname: '/pin', params: { next: 'change' } })} />
      </Card>
      <Button label={t('learners.deleteChild')} icon="trash-outline" variant="danger" loading={deleting} disabled={!online} onPress={remove} testID="parental-delete" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1, gap: 2 },
  group: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
