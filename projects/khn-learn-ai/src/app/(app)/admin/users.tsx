import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AdminUnavailable } from '@/components/admin/AdminUnavailable';
import { Banner, Button, Card, Chip, ListItem, Pill, Screen, Skeleton, Text, TextField } from '@/components/ui';
import type { Role } from '@/domain/admin';
import { useAdminAccess, useAdminMutation, useAdminUsers } from '@/hooks/admin';
import { confirmAsync } from '@/lib/dialogs';
import { setUserRole, type AdminUser } from '@/services/admin';
import { userMessage } from '@/services/errors';
import { useSession } from '@/stores/session';
import { radii, spacing } from '@/theme/tokens';

const ROLES: Role[] = ['member', 'moderator', 'admin'];
const ROLE_TONE = { member: 'slate', moderator: 'teal', admin: 'red' } as const;

export default function AdminUsersScreen() {
  const { t, i18n } = useTranslation();
  const access = useAdminAccess('users');
  const myId = useSession((s) => s.userId);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const users = useAdminUsers(query, access.ready);
  const mutation = useAdminMutation(({ id, role }: { id: string; role: Role }) => setUserRole(id, role), ['users']);

  // Search as the admin types, without a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  if (!access.ready) return <AdminUnavailable allowed={access.allowed} online={access.online} />;

  const changeRole = async (user: AdminUser, role: Role) => {
    if (role === user.role || mutation.isPending) return;
    const ok = await confirmAsync({
      title: t('admin.confirmRoleTitle'),
      message: t('admin.confirmRole', { role: t(`admin.roles.${role}`), name: user.displayName }),
      confirmLabel: t('common.confirm'),
      cancelLabel: t('common.cancel'),
      destructive: role === 'member',
    });
    if (!ok) return;
    setNotice(null);
    mutation.mutate(
      { id: user.id, role },
      {
        onSuccess: () => setNotice({ tone: 'success', message: t('admin.roleChanged') }),
        onError: (e) => setNotice({ tone: 'danger', message: userMessage(e, t) }),
      },
    );
  };

  const list = users.data?.pages.flat() ?? [];

  return (
    <Screen>
      <TextField
        label={t('admin.searchUsers')}
        icon="search"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        testID="admin-users-search"
      />
      {notice ? <Banner tone={notice.tone} message={notice.message} action={{ label: t('common.close'), onPress: () => setNotice(null) }} /> : null}
      {users.error ? <Banner tone="danger" message={userMessage(users.error, t)} /> : null}

      {users.isLoading ? (
        <Skeleton height={240} radius={radii.lg} />
      ) : list.length === 0 ? (
        <Text color="textSecondary">{t('admin.noUsers')}</Text>
      ) : (
        <Card padding="none">
          {list.map((u) => {
            const lastSeen = u.lastSignInAt ? t('admin.lastSignIn', { date: new Date(u.lastSignInAt).toLocaleDateString(i18n.language) }) : t('admin.neverSignedIn');
            const open = openId === u.id;
            return (
              <View key={u.id}>
                <ListItem
                  title={u.id === myId ? `${u.displayName} (${t('admin.you')})` : u.displayName}
                  subtitle={`${u.email} · ${t('admin.learnersCount', { count: u.learners })} · ${lastSeen}`}
                  icon="person-circle-outline"
                  tone={ROLE_TONE[u.role] ?? 'slate'}
                  right={<Pill label={t(`admin.roles.${u.role}`)} tone={ROLE_TONE[u.role] ?? 'slate'} />}
                  onPress={() => setOpenId(open ? null : u.id)}
                  accessibilityHint={t('admin.changeRole')}
                  testID={`admin-user-${u.id}`}
                />
                {open ? (
                  <View style={styles.roles}>
                    <Text variant="caption" color="textSecondary">
                      {t('admin.changeRole')}
                    </Text>
                    <View style={styles.chips} accessibilityRole="radiogroup">
                      {ROLES.map((r) => (
                        <Chip key={r} label={t(`admin.roles.${r}`)} role="radio" selected={u.role === r} onPress={() => void changeRole(u, r)} />
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
      )}

      {users.hasNextPage ? (
        <Button label={t('admin.loadMore')} variant="secondary" loading={users.isFetchingNextPage} onPress={() => void users.fetchNextPage()} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  roles: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
