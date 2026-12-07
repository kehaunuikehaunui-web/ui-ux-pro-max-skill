import '@/i18n';

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorState } from '@/components/ui';
import { initDatabase } from '@/db/client';
import { DB_NAME } from '@/db/schema';
import { useLanguageSync } from '@/i18n/useLanguageSync';
import { queryClient } from '@/lib/query';
import { SessionProvider, useAppSession } from '@/providers/SessionProvider';
import { fontFamily } from '@/theme/tokens';
import { AppThemeProvider, useTheme } from '@/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * expo-router renders this boundary around RootLayout, i.e. outside the
 * providers RootLayout sets up: it brings its own, or the themed error screen
 * would itself throw and leave a blank app.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <RenderError {...props} />
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

function RenderError({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  useEffect(() => {
    console.error('[app] render error', error);
    void SplashScreen.hideAsync().catch(() => undefined);
  }, [error]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.background }}>
      <ErrorState title={t('errors.generic')} message={t('errors.generic')} retryLabel={t('common.retry')} onRetry={retry} />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const [dbError, setDbError] = useState<Error | null>(null);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppThemeProvider>
          <QueryClientProvider client={queryClient}>
            {dbError ? (
              <DatabaseError error={dbError} />
            ) : (
              <SQLiteProvider databaseName={DB_NAME} onInit={initDatabase} onError={setDbError}>
                <SessionProvider>
                  <RootNavigator fontsReady={fontsLoaded || !!fontError} />
                </SessionProvider>
              </SQLiteProvider>
            )}
          </QueryClientProvider>
        </AppThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function DatabaseError({ error }: { error: Error }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  useEffect(() => {
    console.error('[db] initialisation failed', error);
    void SplashScreen.hideAsync().catch(() => undefined);
  }, [error]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.background }}>
      <ErrorState title={t('errors.generic')} message={t('errors.generic')} />
    </View>
  );
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { boot } = useAppSession();
  const theme = useTheme();
  useLanguageSync();
  const ready = fontsReady && boot !== 'loading';

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  const navigationTheme = useMemo(() => {
    const base = theme.dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.text,
        border: theme.colors.border,
        notification: theme.colors.accent,
      },
    };
  }, [theme]);

  if (!ready) return null;

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          headerTitleStyle: { fontFamily: fontFamily.semibold },
        }}
      >
        <Stack.Protected guard={boot === 'auth'}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={boot === 'onboarding'}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={boot === 'app'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Screen name="reset-password" options={{ presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}
