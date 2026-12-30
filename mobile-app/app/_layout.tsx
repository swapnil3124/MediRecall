import NetInfo from '@react-native-community/netinfo';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '../locales/i18n';
import { useThemePalette } from '../hooks/useThemePalette';
import { useAppStore } from '../store/useAppStore';
import { getApiBaseUrl, synchronizeDataset } from '../sync/datasetSync';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();
  const segments = useSegments();

  const initialized = useAppStore((s) => s.initialized);
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  const autoSync = useAppStore((s) => s.autoSync);
  const initializeApp = useAppStore((s) => s.initializeApp);
  const setIsOnline = useAppStore((s) => s.setIsOnline);
  const refreshDatasetMetadata = useAppStore((s) => s.refreshDatasetMetadata);

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online && initialized && autoSync && getApiBaseUrl()) {
        void synchronizeDataset().then(() => refreshDatasetMetadata());
      }
    });
    return () => unsub();
  }, [autoSync, initialized, refreshDatasetMetadata, setIsOnline]);

  useEffect(() => {
    if (!initialized) return;
    void SplashScreen.hideAsync();
    const firstSeg = String(segments[0] ?? '');
    const inOnboarding = firstSeg === 'onboarding';
    if (!onboardingCompleted && !inOnboarding) {
      router.replace('/onboarding');
    } else if (onboardingCompleted && (firstSeg === '' || firstSeg === 'index')) {
      router.replace('/(tabs)');
    }
  }, [initialized, onboardingCompleted, router, segments]);

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.surface },
          headerTintColor: theme.textPrimary,
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="review" options={{ title: t('review.title') }} />
        <Stack.Screen name="result" options={{ title: t('results.viewAlertDetails', 'Verification Result') }} />
        <Stack.Screen name="manual-search" options={{ title: t('manualSearch.title') }} />
        <Stack.Screen name="quarantine" options={{ title: t('quarantine.title') }} />
        <Stack.Screen name="sync" options={{ title: t('sync.title') }} />
        <Stack.Screen name="about" options={{ title: t('settings.about') }} />
        <Stack.Screen name="alert/[id]" options={{ title: t('results.viewAlertDetails') }} />
      </Stack>
    </SafeAreaProvider>
  );
}
