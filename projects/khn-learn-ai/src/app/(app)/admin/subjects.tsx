import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AdminUnavailable } from '@/components/admin/AdminUnavailable';
import { Banner, Button, Card, IconBadge, IconButton, Screen, Skeleton, Text, TextField, type IconName } from '@/components/ui';
import { moveSubject } from '@/domain/admin';
import { useAdminAccess, useAdminMutation, useAdminSubjects } from '@/hooks/admin';
import { updateSubject, type AdminSubject } from '@/services/admin';
import { refreshCatalogue } from '@/services/catalogue';
import { userMessage } from '@/services/errors';
import type { ToneKey } from '@/theme/themes';
import { radii, spacing } from '@/theme/tokens';

const nameValid = (name: string) => {
  const length = name.trim().length;
  return length >= 2 && length <= 40;
};

/** Keeps this device's offline catalogue in step (other devices follow on their next refresh). */
const syncCatalogue = () => void refreshCatalogue().catch(() => undefined);

export default function AdminSubjectsScreen() {
  const { t, i18n } = useTranslation();
  const access = useAdminAccess('subjects');
  const subjects = useAdminSubjects(access.ready);
  const [error, setError] = useState<unknown>(null);
  const move = useAdminMutation(
    async (updates: { id: string; position: number }[]) => {
      for (const u of updates) await updateSubject(u.id, { position: u.position });
    },
    ['subjects'],
    [['subjects']],
  );

  if (!access.ready) return <AdminUnavailable allowed={access.allowed} online={access.online} />;

  const list = subjects.data ?? [];
  const reorder = (id: string, direction: -1 | 1) => {
    const updates = moveSubject(list, id, direction);
    if (updates.length === 0 || move.isPending) return;
    setError(null);
    move.mutate(updates, { onSuccess: syncCatalogue, onError: setError });
  };
  const nameOf = (s: AdminSubject) => (i18n.language.startsWith('en') ? s.nameEn : s.nameFr);

  return (
    <Screen>
      <Text color="textSecondary">{t('admin.subjectsHint')}</Text>
      {subjects.error ? <Banner tone="danger" message={userMessage(subjects.error, t)} /> : null}
      {error ? <Banner tone="danger" message={userMessage(error, t)} /> : null}
      {subjects.isLoading ? (
        <Skeleton height={320} radius={radii.lg} />
      ) : (
        list.map((s, index) => (
          <SubjectCard
            key={s.id}
            subject={s}
            first={index === 0}
            last={index === list.length - 1}
            moving={move.isPending}
            onMove={(direction) => reorder(s.id, direction)}
            label={nameOf(s)}
          />
        ))
      )}
    </Screen>
  );
}

function SubjectCard({
  subject,
  label,
  first,
  last,
  moving,
  onMove,
}: {
  subject: AdminSubject;
  label: string;
  first: boolean;
  last: boolean;
  moving: boolean;
  onMove: (direction: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const [nameFr, setNameFr] = useState(subject.nameFr);
  const [nameEn, setNameEn] = useState(subject.nameEn);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const save = useAdminMutation(() => updateSubject(subject.id, { nameFr, nameEn }), ['subjects'], [['subjects']]);
  const dirty = nameFr.trim() !== subject.nameFr || nameEn.trim() !== subject.nameEn;
  const valid = nameValid(nameFr) && nameValid(nameEn);

  return (
    <Card testID={`admin-subject-${subject.id}`}>
      <View style={styles.header}>
        <IconBadge icon={subject.icon as IconName} tone={subject.tone as ToneKey} size={40} />
        <View style={styles.flex}>
          <Text variant="bodyStrong">{label}</Text>
          <Text variant="caption" color="textSecondary">
            {subject.id}
          </Text>
        </View>
        <IconButton icon="chevron-up" accessibilityLabel={t('admin.moveUp', { name: label })} disabled={first || moving} onPress={() => onMove(-1)} />
        <IconButton icon="chevron-down" accessibilityLabel={t('admin.moveDown', { name: label })} disabled={last || moving} onPress={() => onMove(1)} />
      </View>
      <TextField label={t('admin.nameFr')} value={nameFr} onChangeText={setNameFr} maxLength={40} error={nameValid(nameFr) ? null : t('admin.nameInvalid')} />
      <TextField label={t('admin.nameEn')} value={nameEn} onChangeText={setNameEn} maxLength={40} error={nameValid(nameEn) ? null : t('admin.nameInvalid')} />
      {notice ? <Banner tone={notice.tone} message={notice.message} /> : null}
      <Button
        label={t('common.save')}
        icon="save-outline"
        variant="secondary"
        disabled={!dirty || !valid}
        loading={save.isPending}
        style={styles.save}
        onPress={() =>
          save.mutate(undefined, {
            onSuccess: () => {
              setNotice({ tone: 'success', message: t('admin.saved') });
              syncCatalogue();
            },
            onError: (e) => setNotice({ tone: 'danger', message: userMessage(e, t) }),
          })
        }
        testID={`admin-subject-${subject.id}-save`}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  save: { marginTop: spacing.sm },
});
