import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { ASSISTANT_IDS, type AssistantId } from '@shared/contracts';

import { StatusBanners } from '@/components/learning/StatusBanners';
import { Banner, Button, Card, IconBadge, ListItem, Pill, Screen, SectionHeader, Text, type IconName } from '@/components/ui';
import { useAssistantsStatus, useControls } from '@/hooks/queries';
import { ASSISTANT_META, assistantAccess, type AssistantAccess } from '@/lib/assistants';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { useAppSession } from '@/providers/SessionProvider';
import type { ToneKey } from '@/theme/themes';
import { spacing } from '@/theme/tokens';

type Tool = { icon: IconName; tone: ToneKey; title: string; href: Href; testID: string };

const ACCESS_PILL = {
  disabled: 'assistants.disabled',
  ai_disabled: 'assistants.notAllowed',
  not_allowed: 'assistants.notAllowed',
} as const satisfies Record<Exclude<AssistantAccess, 'ok' | 'guest'>, string>;

export default function AssistantsScreen() {
  const { t } = useTranslation();
  const { learner, isGuest, isChildMode } = useAppSession();
  const online = useOnline();
  const controls = useControls(isChildMode ? (learner?.id ?? null) : null);
  const serverStatus = useAssistantsStatus(!isGuest && online && isBackendConfigured);

  const accessOf = (id: AssistantId) =>
    assistantAccess({ id, isGuest, isChild: isChildMode, controls: controls.data, enabledOnServer: serverStatus.data?.[id] });
  const aiDisabledForChild = isChildMode && (!controls.data || !controls.data.aiEnabled);
  const courseCreationAllowed = !isChildMode || (!!controls.data?.aiEnabled && controls.data.courseGenerationEnabled);

  const open = (id: AssistantId) => {
    if (id === 'voice') router.push('/voice');
    else router.push({ pathname: '/chat/[assistant]', params: { assistant: id } });
  };

  const tools: Tool[] = [
    { icon: 'document-text-outline', tone: 'teal', title: t('tools.summarizeTitle'), href: '/tools/summarize', testID: 'tool-summarize' },
    { icon: 'language-outline', tone: 'blue', title: t('tools.translateTitle'), href: '/tools/translate', testID: 'tool-translate' },
    { icon: 'timer-outline', tone: 'orange', title: t('exam.title'), href: '/exam', testID: 'tool-exam' },
    ...(isGuest ? [] : [{ icon: 'time-outline' as IconName, tone: 'slate' as ToneKey, title: t('chat.history'), href: '/chat/history' as Href, testID: 'tool-history' }]),
  ];

  return (
    <Screen insetTop>
      <View style={styles.header}>
        <Text variant="title1" accessibilityRole="header">
          {t('assistants.title')}
        </Text>
        <Text color="textSecondary">{t('assistants.subtitle')}</Text>
      </View>

      <StatusBanners />
      {aiDisabledForChild ? <Banner tone="warning" icon="lock-closed-outline" message={t('errors.aiDisabledByParent')} /> : null}

      <View style={styles.grid}>
        {ASSISTANT_IDS.map((id) => {
          const meta = ASSISTANT_META[id];
          const access = accessOf(id);
          const locked = access !== 'ok' && access !== 'guest';
          const name = t(`assistants.${id}.name`);
          return (
            <Card
              key={id}
              onPress={locked ? undefined : () => open(id)}
              style={[styles.card, locked && styles.locked]}
              padding="md"
              accessibilityLabel={locked ? `${name}, ${t(ACCESS_PILL[access])}` : name}
              accessibilityHint={t(`assistants.${id}.description`)}
              testID={`assistant-${id}`}
            >
              <View style={styles.cardTop}>
                <IconBadge icon={meta.icon} tone={meta.tone} size={44} />
                {locked ? <Pill label={t(ACCESS_PILL[access])} tone="slate" icon="lock-closed-outline" /> : null}
              </View>
              <Text variant="bodyStrong" numberOfLines={1}>
                {name}
              </Text>
              <Text variant="caption" color="textSecondary" numberOfLines={3}>
                {t(`assistants.${id}.description`)}
              </Text>
            </Card>
          );
        })}
      </View>

      <SectionHeader title={t('assistants.agentsTitle')} />
      <Card variant="primarySoft">
        <View style={styles.agents}>
          <IconBadge icon="git-network-outline" tone="violet" size={48} />
          <Text variant="callout" style={styles.flex}>
            {t('assistants.agentsDescription')}
          </Text>
        </View>
        <Button
          label={t('home.createCourse')}
          icon="sparkles-outline"
          onPress={() => router.push('/tools/create-course')}
          disabled={!courseCreationAllowed}
          style={styles.agentsButton}
          testID="open-create-course"
        />
      </Card>

      <SectionHeader title={t('assistants.toolsTitle')} />
      <Card padding="sm">
        {tools.map((tool) => (
          <ListItem key={tool.testID} icon={tool.icon} tone={tool.tone} title={tool.title} onPress={() => router.push(tool.href)} testID={tool.testID} />
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  card: { flexBasis: '47%', flexGrow: 1, minWidth: 150, gap: spacing.sm, minHeight: 150 },
  locked: { opacity: 0.6 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  agents: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  agentsButton: { marginTop: spacing.md },
  flex: { flex: 1 },
});
