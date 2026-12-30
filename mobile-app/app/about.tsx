import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, DisclaimerBanner, MediRecallLogo } from '../components/ui';
import { SPACING } from '../constants/theme';
import { useThemePalette } from '../hooks/useThemePalette';

export default function AboutScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.hero}>
          <MediRecallLogo size={56} primary={theme.primary} />
          <Text style={[styles.title, { color: theme.textPrimary }]}>{t('appName')}</Text>
          <Text style={[styles.tagline, { color: theme.primary }]}>{t('tagline')}</Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            Version 1.0.0 • Team Helios • INCURSION 2027 (FH-2)
          </Text>
        </View>

        <Card theme={theme} style={{ gap: 6 }}>
          <Text style={[styles.head, { color: theme.textPrimary }]}>
            {t('settings.safety')}
          </Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>{t('disclaimer.full')}</Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            MediRecall is an independent educational and public-health tool created by Team Helios.
            It is not affiliated with, endorsed by, or an official application of CDSCO or any
            government agency.
          </Text>
        </Card>

        <Card theme={theme} style={{ gap: 6 }}>
          <Text style={[styles.head, { color: theme.textPrimary }]}>
            Data Source Attribution
          </Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            Alert records are extracted from publicly accessible monthly NSQ and spurious drug
            alert PDFs published by the Central Drugs Standard Control Organisation (cdsco.gov.in),
            reviewed before packaging, and traced to source document titles, URLs, and page numbers.
          </Text>
        </Card>

        <Card theme={theme} style={{ gap: 6 }}>
          <Text style={[styles.head, { color: theme.textPrimary }]}>
            {t('settings.privacy')}
          </Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            • All camera scanning, OpenCV preprocessing, Google ML Kit OCR, and SQLite batch
            verification run 100% locally on your device.{'\n'}• Medicine images are NOT uploaded to
            any server.{'\n'}• No patient names, prescriptions, or personal accounts are collected.
            {'\n'}• Temporary preprocessed images are deleted automatically after verification.
          </Text>
        </Card>

        <Card theme={theme} style={{ gap: 6 }}>
          <Text style={[styles.head, { color: theme.textPrimary }]}>{t('settings.help')}</Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            Q: Why did a scan return NEAR MATCH?{'\n'}
            A: Foil glare, dot-matrix ink, or partial text can cause character confusion (such as O/0
            or I/1) or conflicting manufacturer/medicine details. Always inspect the official alert
            record before taking action.{'\n\n'}
            Q: Does NOT LISTED mean the medicine is safe?{'\n'}
            A: No. It only means no matching record was found in the locally stored alert dataset.
          </Text>
        </Card>

        <DisclaimerBanner text={t('disclaimer.coverageWarning')} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  hero: { alignItems: 'center', gap: 6, marginVertical: SPACING.sm },
  title: { fontSize: 24, fontWeight: '800' },
  tagline: { fontSize: 13, fontWeight: '700' },
  head: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 19 },
});
