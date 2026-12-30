import { useRouter } from 'expo-router';
import { Search } from 'lucide-react-native';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner } from '../components/ui';
import { RADIUS, SPACING } from '../constants/theme';
import { saveScanHistory, sqliteCandidateProvider } from '../database/db';
import { useThemePalette } from '../hooks/useThemePalette';
import { useAppStore } from '../store/useAppStore';
import { verifyMedicine } from '../verification/engine';

export default function ManualSearchScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();

  const datasetMetadata = useAppStore((s) => s.datasetMetadata);
  const saveHistoryEnabled = useAppStore((s) => s.saveScanHistory);
  const setScanSession = useAppStore((s) => s.setScanSession);

  const [batchNumber, setBatchNumber] = useState('');
  const [medicineName, setMedicineName] = useState('');
  const [manufacturerName, setManufacturerName] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSearch = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const fields = {
        medicineName: medicineName.trim() || null,
        batchNumber: batchNumber.trim() || null,
        manufacturerName: manufacturerName.trim() || null,
        expiryDate: expiryDate.trim() || null,
        manufacturingDate: null,
        strength: null,
        dosageForm: null,
        rawOcrText: '',
        imageQualityStatus: 'MANUAL' as const,
        manualCorrected: true,
      };
      const res = await verifyMedicine(fields, sqliteCandidateProvider, datasetMetadata, 0);
      setScanSession({
        imageUri: null,
        workingOriginalUri: null,
        tempUris: [],
        quality: null,
        extractedFields: fields,
        ocrTimeMs: 0,
        lastResult: res,
      });

      if (saveHistoryEnabled) {
        await saveScanHistory({
          scanUuid: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          scannedAt: new Date().toISOString(),
          medicineName: fields.medicineName,
          batchNumber: fields.batchNumber,
          manufacturerName: fields.manufacturerName,
          expiryDate: fields.expiryDate,
          verificationOutcome: res.outcome,
          matchedRecordId: res.primaryCandidate?.record.recordId || null,
          datasetVersion: datasetMetadata.datasetVersion,
          ocrTimeMs: 0,
          matchTimeMs: res.matchTimeMs,
          totalTimeMs: res.totalTimeMs,
          rawOcrText: null,
          manualCorrected: true,
        });
      }

      router.push('/result');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: theme.textPrimary }]}>{t('manualSearch.title')}</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          {t('manualSearch.subtitle')}
        </Text>

        <Card theme={theme} style={{ gap: SPACING.md }}>
          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              {t('review.batchNumber')} *
            </Text>
            <TextInput
              value={batchNumber}
              onChangeText={setBatchNumber}
              placeholder={t('manualSearch.batchPlaceholder')}
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="characters"
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            />
          </View>
          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              {t('review.medicineName')}
            </Text>
            <TextInput
              value={medicineName}
              onChangeText={setMedicineName}
              placeholder={t('manualSearch.medicinePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            />
          </View>
          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              {t('review.manufacturer')}
            </Text>
            <TextInput
              value={manufacturerName}
              onChangeText={setManufacturerName}
              placeholder={t('manualSearch.manufacturerPlaceholder')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            />
          </View>
          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              {t('review.expiryDate')}
            </Text>
            <TextInput
              value={expiryDate}
              onChangeText={setExpiryDate}
              placeholder={t('manualSearch.expiryPlaceholder')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            />
          </View>
        </Card>

        <AppButton
          title={t('manualSearch.searchButton')}
          onPress={() => void handleSearch()}
          loading={loading}
          theme={theme}
          icon={<Search size={18} color={theme.white} />}
        />

        <DisclaimerBanner text={t('disclaimer.full')} theme={theme} />
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 14 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    fontSize: 15,
    minHeight: 48,
  },
});
