import { useRouter } from 'expo-router';
import { CheckCircle2, Camera, ShieldCheck } from 'lucide-react-native';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner, MediRecallLogo } from '../components/ui';
import { RADIUS, SPACING } from '../constants/theme';
import { useThemePalette } from '../hooks/useThemePalette';
import { useAppStore } from '../store/useAppStore';

export default function OnboardingScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const [step, setStep] = useState(0);

  const slides = [
    {
      title: t('onboarding.slide1Title'),
      body: t('onboarding.slide1Body'),
      icon: <ShieldCheck size={40} color={theme.primary} />,
    },
    {
      title: t('onboarding.slide2Title'),
      body: t('onboarding.slide2Body'),
      icon: <Camera size={40} color={theme.primary} />,
    },
    {
      title: t('onboarding.slide3Title'),
      body: t('onboarding.slide3Body'),
      icon: <CheckCircle2 size={40} color={theme.primary} />,
    },
  ];

  const handleFinish = async () => {
    await completeOnboarding();
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <MediRecallLogo size={52} primary={theme.primary} />
          <Text style={[styles.brand, { color: theme.textPrimary }]}>{t('appName')}</Text>
          <Text style={[styles.tagline, { color: theme.primary }]}>{t('tagline')}</Text>
        </View>

        <Card theme={theme} style={styles.slideCard}>
          <View style={[styles.iconBox, { backgroundColor: theme.primaryLight }]}>
            {slides[step].icon}
          </View>
          <Text style={[styles.slideTitle, { color: theme.textPrimary }]}>
            {slides[step].title}
          </Text>
          <Text style={[styles.slideBody, { color: theme.textSecondary }]}>
            {slides[step].body}
          </Text>

          <View style={styles.dots}>
            {slides.map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.dot,
                  {
                    backgroundColor: idx === step ? theme.primary : theme.border,
                    width: idx === step ? 22 : 8,
                  },
                ]}
              />
            ))}
          </View>
        </Card>

        <DisclaimerBanner text={t('disclaimer.full')} theme={theme} />

        <View style={styles.actions}>
          {step < slides.length - 1 ? (
            <>
              <AppButton
                title={t('onboarding.next')}
                onPress={() => setStep((s) => s + 1)}
                theme={theme}
              />
              <AppButton
                title={t('onboarding.skip')}
                onPress={() => void handleFinish()}
                theme={theme}
                variant="outline"
              />
            </>
          ) : (
            <AppButton
              title={t('onboarding.getStarted')}
              onPress={() => void handleFinish()}
              theme={theme}
            />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.xl, flexGrow: 1, justifyContent: 'space-between', gap: SPACING.lg },
  header: { alignItems: 'center', marginTop: SPACING.lg, gap: 6 },
  brand: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  tagline: { fontSize: 14, fontWeight: '700' },
  slideCard: { alignItems: 'center', paddingVertical: SPACING.xxl, gap: SPACING.md },
  iconBox: {
    width: 76,
    height: 76,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  slideBody: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 6, marginTop: SPACING.sm },
  dot: { height: 8, borderRadius: 4 },
  actions: { gap: SPACING.sm, marginBottom: SPACING.md },
});
