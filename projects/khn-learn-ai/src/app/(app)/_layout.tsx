import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { TimeLimitGate } from '@/components/family/TimeLimitGate';
import { useReminderSync } from '@/hooks/useReminderSync';
import { useUsageTracker } from '@/hooks/useUsageTracker';
import { useAppSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily } from '@/theme/tokens';

export default function AppLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { learner } = useAppSession();
  useUsageTracker(learner?.id ?? null);
  useReminderSync();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fontFamily.semibold },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="course/[id]" options={{ title: '' }} />
        <Stack.Screen name="lesson/[id]" options={{ title: '' }} />
        <Stack.Screen name="quiz/[courseId]" options={{ title: t('quiz.title'), gestureEnabled: false }} />
        <Stack.Screen name="chat/[assistant]" options={{ title: '' }} />
        <Stack.Screen name="chat/history" options={{ title: t('chat.history') }} />
        <Stack.Screen name="voice" options={{ title: t('voice.title') }} />
        <Stack.Screen name="tools/create-course" options={{ title: t('home.createCourse') }} />
        <Stack.Screen name="tools/summarize" options={{ title: t('tools.summarizeTitle') }} />
        <Stack.Screen name="tools/translate" options={{ title: t('tools.translateTitle') }} />
        <Stack.Screen name="exam/index" options={{ title: t('exam.title') }} />
        <Stack.Screen name="exam/session" options={{ title: t('exam.title'), gestureEnabled: false }} />
        <Stack.Screen name="review" options={{ title: t('revise.flashcards') }} />
        <Stack.Screen name="deck/[id]" options={{ title: '' }} />
        <Stack.Screen name="sheet/[id]" options={{ title: t('tools.sheetTitle') }} />
        <Stack.Screen name="badges" options={{ title: t('profile.badges') }} />
        <Stack.Screen name="settings/index" options={{ title: t('settings.title') }} />
        <Stack.Screen name="settings/memory" options={{ title: t('settings.memory') }} />
        <Stack.Screen name="settings/privacy" options={{ title: t('settings.privacy') }} />
        <Stack.Screen name="learners/index" options={{ title: t('learners.title') }} />
        <Stack.Screen name="learners/new" options={{ title: t('learners.addChild') }} />
        <Stack.Screen name="parental/[learnerId]" options={{ title: t('parental.title') }} />
        <Stack.Screen name="pin" options={{ presentation: 'modal', title: t('parental.pinEnter') }} />
        <Stack.Screen name="report" options={{ presentation: 'modal', title: t('report.title') }} />
        <Stack.Screen name="admin/index" options={{ title: t('admin.title') }} />
        <Stack.Screen name="admin/users" options={{ title: t('admin.users') }} />
        <Stack.Screen name="admin/courses" options={{ title: t('admin.courses') }} />
        <Stack.Screen name="admin/reports" options={{ title: t('admin.reports') }} />
        <Stack.Screen name="admin/assistants" options={{ title: t('admin.assistantsConfig') }} />
        <Stack.Screen name="admin/subjects" options={{ title: t('admin.subjects') }} />
      </Stack>
      <TimeLimitGate />
    </View>
  );
}
