import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Avatar, Banner, Button, Card, IconButton, Pill, PressableScale, Screen, Text } from '@/components/ui';
import type { Learner } from '@/db/types';
import { ageFromBirthYear } from '@/domain/age';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';
import { hasParentPin } from '@/services/parental-pin';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { spacing } from '@/theme/tokens';

export default function LearnersScreen() {
  const { t } = useTranslation();
  const { learners, learner: active, isGuest, isChildMode } = useAppSession();
  const online = useOnline();
  const self = learners.find((l) => l.kind === 'self');
  const children = learners.filter((l) => l.kind === 'child');

  const select = async (target: Learner) => {
    if (target.id === active?.id) return;
    if (isChildMode) {
      // Leaving a child profile always needs the parent code.
      router.push({ pathname: '/pin', params: { next: target.kind === 'self' ? 'exit' : `switch:${target.id}` } });
      return;
    }
    if (target.kind === 'child' && !(await hasParentPin())) {
      // A parent code must exist before a child can use the app alone.
      router.push({ pathname: '/pin', params: { next: `switch:${target.id}` } });
      return;
    }
    useSession.getState().setActiveLearner(target.id);
    router.dismissTo('/');
  };

  const describe = (l: Learner) => {
    const parts: string[] = [t(`levels.${l.level}`)];
    if (l.kind === 'child' && l.birthYear > 0) parts.push(t('learners.age', { count: ageFromBirthYear(l.birthYear) }));
    return parts.join(' · ');
  };

  if (isGuest) {
    return (
      <Screen>
        <Banner tone="info" icon="people-outline" message={t('learners.accountRequired')} />
        {isBackendConfigured ? <Button label={t('profile.signIn')} onPress={() => useSettings.getState().setGuestMode(false)} /> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title2" accessibilityRole="header">
        {t('learners.switchTitle')}
      </Text>
      {[self, ...children].filter((l): l is Learner => !!l).map((l) => (
        <Card key={l.id} variant={l.id === active?.id ? 'primarySoft' : 'default'}>
          <View style={styles.row}>
            <PressableScale
              style={styles.main}
              onPress={() => void select(l)}
              accessibilityRole="button"
              accessibilityLabel={`${l.displayName}, ${l.kind === 'self' ? t('learners.me') : t('learners.child')}`}
              accessibilityHint={l.id === active?.id ? t('learners.active') : t('learners.enter')}
              accessibilityState={{ selected: l.id === active?.id }}
              testID={`learner-${l.kind}-${l.id}`}
            >
              <Avatar name={l.displayName} tone={l.avatarTone} size={52} />
              <View style={styles.flex}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {l.displayName}
                </Text>
                <Text variant="caption" color="textSecondary" numberOfLines={1}>
                  {l.kind === 'self' ? t('learners.me') : t('learners.child')} · {describe(l)}
                </Text>
                {l.id === active?.id ? <Pill label={t('learners.active')} tone="green" icon="checkmark-circle" /> : null}
              </View>
            </PressableScale>
            {l.kind === 'child' && !isChildMode ? (
              <IconButton
                icon="shield-checkmark-outline"
                variant="soft"
                accessibilityLabel={`${t('parental.title')} : ${l.displayName}`}
                onPress={() => router.push({ pathname: '/pin', params: { next: `parental:${l.id}` } })}
                testID={`learner-parental-${l.id}`}
              />
            ) : null}
          </View>
        </Card>
      ))}

      {!isChildMode ? (
        <>
          <Text variant="caption" color="textSecondary">
            {t('learners.childHint')}
          </Text>
          {!online ? <Banner tone="warning" icon="cloud-offline-outline" message={t('learners.onlineRequired')} /> : null}
          <Button
            label={t('learners.addChild')}
            icon="person-add-outline"
            variant="secondary"
            disabled={!online || children.length >= 6}
            onPress={() => router.push('/learners/new')}
            testID="learners-add-child"
          />
          {children.length >= 6 ? <Text color="textSecondary">{t('errors.tooManyChildren')}</Text> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1, gap: 2, alignItems: 'flex-start' },
});
