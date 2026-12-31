import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  configureForegroundNotificationHandler,
  subscribeToNotificationResponses,
} from '@/data';
import { StudyProvider } from '@/features/study';

configureForegroundNotificationHandler();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  useEffect(() => {
    return subscribeToNotificationResponses(() => {
      router.replace('/');
    });
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
        <StudyProvider>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="session" />
            <Stack.Screen name="summary" />
            <Stack.Screen name="settings" />
            <Stack.Screen name="import" />
          </Stack>
        </StudyProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
