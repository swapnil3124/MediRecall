import { useLocalSearchParams } from 'expo-router';
import { ExternalLink } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner, StatusBadge } from '../../components/ui';
import { SPACING } from '../../constants/theme';
import { getAlertById } from '../../database/db';
import { useThemePalette } from '../../hooks/useThemePalette';
import { useAppStore } from '../../store/useAppStore';
import { AlertRecord } from '../../verification/types';

export default function AlertDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useThemePalette();
  const isOnline = useAppStore((s) => s.isOnline);
  const [record, setRecord] = useState<AlertRecord | null>(null);

  useEffect(() => {
    if (id) {
      void getAlertById(String(id)).then(setRecord);
    }
  }, [id]);

  if (!record) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
        <View style={styles.center}>
          <Text style={{ color: theme.textSecondary }}>Loading alert record...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const openPdf = async () => {
    if (!isOnline) {
      Alert.alert(t('status.offline'), t('results.offlinePdfWarning'));
      return;
    }
    try {
      await Linking.openURL(record.sourcePdfUrl);
    } catch {
      Alert.alert('Error', 'Could not open PDF URL.');
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <StatusBadge
          label={record.alertCategory}
          tone={record.alertCategory === 'SPURIOUS' ? 'match' : 'nearMatch'}
          theme={theme}
        />
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          {record.medicineName || 'Unknown Medicine'}
        </Text>

        <Card theme={theme} style={{ gap: SPACING.sm }}>
          <DetailItem label={t('review.batchNumber')} value={record.batchNumber || 'N/A'} theme={theme} />
          <DetailItem label={t('review.manufacturer')} value={record.manufacturerName || 'Not specified'} theme={theme} />
          {record.manufacturerAddress ? (
            <DetailItem label="Manufacturer Address" value={record.manufacturerAddress} theme={theme} />
          ) : null}
          <DetailItem label={t('review.mfgDate')} value={record.manufacturingDate || 'Not specified'} theme={theme} />
          <DetailItem label={t('review.expiryDate')} value={record.expiryDate || 'Not specified'} theme={theme} />
          <DetailItem label={t('results.failureReason')} value={record.failureReason || 'Not specified'} theme={theme} />
          <DetailItem label={t('results.testingLab')} value={record.testingLab || 'Not specified'} theme={theme} />
        </Card>

        <Card theme={theme} style={{ gap: SPACING.sm }}>
          <Text style={[styles.sectionHead, { color: theme.textPrimary }]}>
            {t('results.sourceDocument')}
          </Text>
          <DetailItem label="Document Title" value={record.sourceDocumentTitle} theme={theme} />
          <DetailItem label={t('results.pubDate')} value={record.alertPublicationDate || 'N/A'} theme={theme} />
          <DetailItem label="Page Number" value={String(record.sourcePageNumber)} theme={theme} />
          <DetailItem label="Review Status" value={record.reviewStatus} theme={theme} />
        </Card>

        <AppButton
          title={t('results.openSourcePdf')}
          onPress={() => void openPdf()}
          theme={theme}
          icon={<ExternalLink size={18} color={theme.white} />}
        />

        <DisclaimerBanner text={t('disclaimer.full')} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailItem({
  label,
  value,
  theme,
}: {
  label: string;
  value: string;
  theme: ReturnType<typeof useThemePalette>;
}) {
  return (
    <View>
      <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 14, color: theme.textPrimary, marginTop: 2 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  title: { fontSize: 21, fontWeight: '800' },
  sectionHead: { fontSize: 15, fontWeight: '700' },
});
