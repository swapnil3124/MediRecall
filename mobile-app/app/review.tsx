import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Crop,
  Database,
  Expand,
  RotateCcw,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner, StatusBadge } from '../components/ui';
import { RADIUS, SPACING } from '../constants/theme';
import { saveScanHistory, sqliteCandidateProvider } from '../database/db';
import { useThemePalette } from '../hooks/useThemePalette';
import { disposeOcrTempFiles } from '../ocr/ocrPipeline';
import { FieldReliabilityState } from '../ocr/types';
import { useAppStore } from '../store/useAppStore';
import { findDatabaseCandidates, verifyMedicine } from '../verification/engine';
import { CandidateMatch } from '../verification/types';

function reliabilityBadgeInfo(
  state: FieldReliabilityState | undefined,
  hasValue: boolean
): { labelKey: string; fallback: string; tone: 'primary' | 'nearMatch' | 'notListed' } {
  const effective: FieldReliabilityState =
    state || (hasValue ? 'NEEDS_REVIEW' : 'NOT_DETECTED');
  switch (effective) {
    case 'RELIABLY_DETECTED':
      return { labelKey: 'review.reliability.reliable', fallback: 'Reliably Detected', tone: 'primary' };
    case 'MANUALLY_CONFIRMED':
      return { labelKey: 'review.reliability.confirmed', fallback: 'Manually Confirmed', tone: 'primary' };
    case 'MANUALLY_ENTERED':
      return { labelKey: 'review.reliability.manual', fallback: 'Manually Entered', tone: 'primary' };
    case 'NEEDS_REVIEW':
      return { labelKey: 'review.reliability.needsReview', fallback: 'Needs Review', tone: 'nearMatch' };
    case 'NOT_DETECTED':
    default:
      return { labelKey: 'review.reliability.notDetected', fallback: 'Not Detected', tone: 'notListed' };
  }
}

export default function OcrReviewScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();
  const { width: windowW } = useWindowDimensions();

  const scanSession = useAppStore((s) => s.scanSession);
  const setScanSession = useAppStore((s) => s.setScanSession);
  const datasetMetadata = useAppStore((s) => s.datasetMetadata);
  const saveHistoryEnabled = useAppStore((s) => s.saveScanHistory);

  const initial = scanSession.extractedFields;
  const [medicineName, setMedicineName] = useState(initial?.medicineName || '');
  const [batchNumber, setBatchNumber] = useState(initial?.batchNumber || '');
  const [manufacturerName, setManufacturerName] = useState(initial?.manufacturerName || '');
  const [expiryDate, setExpiryDate] = useState(initial?.expiryDate || '');
  const [manufacturingDate, setManufacturingDate] = useState(initial?.manufacturingDate || '');

  const [showRawOcr, setShowRawOcr] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [showCandidates, setShowCandidates] = useState(true);
  const [dbCandidates, setDbCandidates] = useState<CandidateMatch[]>([]);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (scanSession.extractedFields) {
      setMedicineName(scanSession.extractedFields.medicineName || '');
      setBatchNumber(scanSession.extractedFields.batchNumber || '');
      setManufacturerName(scanSession.extractedFields.manufacturerName || '');
      setExpiryDate(scanSession.extractedFields.expiryDate || '');
      setManufacturingDate(scanSession.extractedFields.manufacturingDate || '');
    }
  }, [scanSession.extractedFields]);

  // Live Database-Assisted Candidate Identification (strictly read-only hints, never overwrites fields)
  useEffect(() => {
    let active = true;
    const trimmedBatch = batchNumber.trim();
    if (trimmedBatch.length < 2) {
      setDbCandidates([]);
      return;
    }
    const timer = setTimeout(() => {
      void findDatabaseCandidates(
        {
          batchNumber: trimmedBatch,
          medicineName: medicineName.trim() || null,
          manufacturerName: manufacturerName.trim() || null,
          expiryDate: expiryDate.trim() || null,
        },
        sqliteCandidateProvider,
        undefined,
        5
      )
        .then((res) => {
          if (active) setDbCandidates(res);
        })
        .catch(() => {
          if (active) setDbCandidates([]);
        });
    }, 240);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [batchNumber, medicineName, manufacturerName, expiryDate]);

  const quality = scanSession.quality;
  const warnings = quality?.warnings || [];

  const fieldStates = useMemo(() => {
    const ev = initial?.fieldEvidence;
    const resolveState = (
      currentVal: string,
      origVal: string | null | undefined,
      origState: FieldReliabilityState | undefined
    ): FieldReliabilityState => {
      const trimmedNow = currentVal.trim();
      const trimmedOrig = (origVal || '').trim();
      if (!trimmedNow) return 'NOT_DETECTED';
      if (trimmedNow !== trimmedOrig) {
        return trimmedOrig ? 'MANUALLY_CONFIRMED' : 'MANUALLY_ENTERED';
      }
      return origState || 'NEEDS_REVIEW';
    };

    return {
      batchNumber: resolveState(batchNumber, initial?.batchNumber, ev?.batchNumber?.reliability),
      medicineName: resolveState(medicineName, initial?.medicineName, ev?.medicineName?.reliability),
      manufacturerName: resolveState(
        manufacturerName,
        initial?.manufacturerName,
        ev?.manufacturerName?.reliability
      ),
      expiryDate: resolveState(expiryDate, initial?.expiryDate, ev?.expiryDate?.reliability),
      manufacturingDate: resolveState(
        manufacturingDate,
        initial?.manufacturingDate,
        ev?.manufacturingDate?.reliability
      ),
    };
  }, [batchNumber, medicineName, manufacturerName, expiryDate, manufacturingDate, initial]);

  const handleVerify = async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      const manualCorrected =
        medicineName.trim() !== (initial?.medicineName || '') ||
        batchNumber.trim() !== (initial?.batchNumber || '') ||
        manufacturerName.trim() !== (initial?.manufacturerName || '') ||
        expiryDate.trim() !== (initial?.expiryDate || '') ||
        manufacturingDate.trim() !== (initial?.manufacturingDate || '');

      const updatedFields = {
        medicineName: medicineName.trim() || null,
        batchNumber: batchNumber.trim() || null,
        manufacturerName: manufacturerName.trim() || null,
        expiryDate: expiryDate.trim() || null,
        manufacturingDate: manufacturingDate.trim() || null,
        strength: initial?.strength || null,
        dosageForm: initial?.dosageForm || null,
        rawOcrText: initial?.rawOcrText || '',
        imageQualityStatus: quality?.qualityStatus || 'GOOD',
        imageQualityWarnings: warnings,
        manualCorrected,
        fieldEvidence: initial?.fieldEvidence,
      };

      const result = await verifyMedicine(
        updatedFields,
        sqliteCandidateProvider,
        datasetMetadata,
        scanSession.ocrTimeMs
      );

      setScanSession({
        extractedFields: updatedFields,
        lastResult: result,
      });

      if (saveHistoryEnabled) {
        await saveScanHistory({
          scanUuid: `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          scannedAt: new Date().toISOString(),
          medicineName: updatedFields.medicineName,
          batchNumber: updatedFields.batchNumber,
          manufacturerName: updatedFields.manufacturerName,
          expiryDate: updatedFields.expiryDate,
          verificationOutcome: result.outcome,
          matchedRecordId: result.primaryCandidate?.record.recordId || null,
          datasetVersion: datasetMetadata.datasetVersion,
          ocrTimeMs: result.ocrTimeMs,
          matchTimeMs: result.matchTimeMs,
          totalTimeMs: result.totalTimeMs,
          rawOcrText: updatedFields.rawOcrText,
          manualCorrected,
        });
      }

      await disposeOcrTempFiles(scanSession.tempUris);
      router.push('/result');
    } finally {
      setVerifying(false);
    }
  };

  const displayImageUri = scanSession.workingOriginalUri || scanSession.imageUri;
  const stackDatesVertically = windowW < 365;

  const renderFieldHeader = (
    label: string,
    required: boolean,
    state: FieldReliabilityState,
    hasVal: boolean
  ) => {
    const info = reliabilityBadgeInfo(state, hasVal);
    return (
      <View style={styles.fieldHeaderRow}>
        <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
          {label}
          {required ? ' *' : ''}
        </Text>
        <StatusBadge
          label={t(info.labelKey, info.fallback)}
          tone={info.tone}
          theme={theme}
        />
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.title, { color: theme.textPrimary }]}>{t('review.title')}</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {t('review.subtitle')}
          </Text>

          {displayImageUri ? (
            <Pressable
              onPress={() => setShowImageModal(true)}
              accessibilityRole="button"
              accessibilityLabel={t('review.inspectImage', 'Expand captured image')}
            >
              <Card theme={theme} style={{ padding: SPACING.sm }}>
                <Image source={{ uri: displayImageUri }} style={styles.preview} resizeMode="contain" />
                <View style={[styles.zoomHint, { backgroundColor: theme.surfaceElevated }]}>
                  <Expand size={13} color={theme.primary} />
                  <Text style={{ fontSize: 11, fontWeight: '600', color: theme.primary }}>
                    {t('review.tapToZoom', 'Tap image to zoom & inspect packaging')}
                  </Text>
                </View>
              </Card>
            </Pressable>
          ) : null}

          {quality ? (
            <Card theme={theme} style={{ gap: SPACING.xs }}>
              <View style={styles.qualRow}>
                <Text style={[styles.qualLabel, { color: theme.textPrimary }]}>
                  {t('review.qualityStatus')}:
                </Text>
                <StatusBadge
                  label={quality.qualityStatus}
                  tone={
                    quality.qualityStatus === 'GOOD'
                      ? 'primary'
                      : quality.qualityStatus === 'FAIR'
                        ? 'nearMatch'
                        : 'match'
                  }
                  theme={theme}
                />
              </View>
              {warnings.map((w) => (
                <View key={w} style={styles.warnRow}>
                  <AlertTriangle size={14} color={theme.nearMatch} />
                  <Text style={{ color: theme.nearMatch, fontSize: 12, flex: 1 }}>
                    {t(`scanner.warnings.${w}`, { defaultValue: w })}
                  </Text>
                </View>
              ))}
            </Card>
          ) : null}

          <Card theme={theme} style={{ gap: SPACING.md }}>
            <View>
              {renderFieldHeader(
                t('review.batchNumber'),
                true,
                fieldStates.batchNumber,
                Boolean(batchNumber.trim())
              )}
              <TextInput
                value={batchNumber}
                onChangeText={setBatchNumber}
                placeholder="e.g. GTL1317"
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="characters"
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    borderColor: !batchNumber.trim() ? theme.nearMatch : theme.border,
                    backgroundColor: theme.surfaceElevated,
                  },
                ]}
              />
              {!batchNumber.trim() ? (
                <Text style={{ color: theme.nearMatch, fontSize: 11, marginTop: 4 }}>
                  {t(
                    'review.batchRequiredHint',
                    'Required: enter the batch/lot code printed on the pack before confirming.'
                  )}
                </Text>
              ) : null}
            </View>

            <View>
              {renderFieldHeader(
                t('review.medicineName'),
                false,
                fieldStates.medicineName,
                Boolean(medicineName.trim())
              )}
              <TextInput
                value={medicineName}
                onChangeText={setMedicineName}
                placeholder="e.g. Azithromycin Tablets IP 500 mg"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceElevated,
                  },
                ]}
              />
            </View>

            <View>
              {renderFieldHeader(
                t('review.manufacturer'),
                false,
                fieldStates.manufacturerName,
                Boolean(manufacturerName.trim())
              )}
              <TextInput
                value={manufacturerName}
                onChangeText={setManufacturerName}
                placeholder="e.g. M/s. Vivek Pharmachem"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceElevated,
                  },
                ]}
              />
            </View>

            <View style={[styles.datesContainer, stackDatesVertically && { flexDirection: 'column' }]}>
              <View style={{ flex: 1 }}>
                {renderFieldHeader(
                  t('review.expiryDate'),
                  false,
                  fieldStates.expiryDate,
                  Boolean(expiryDate.trim())
                )}
                <TextInput
                  value={expiryDate}
                  onChangeText={setExpiryDate}
                  placeholder="MM/YYYY"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    {
                      color: theme.textPrimary,
                      borderColor: theme.border,
                      backgroundColor: theme.surfaceElevated,
                    },
                  ]}
                />
              </View>
              <View style={{ flex: 1 }}>
                {renderFieldHeader(
                  t('review.mfgDate'),
                  false,
                  fieldStates.manufacturingDate,
                  Boolean(manufacturingDate.trim())
                )}
                <TextInput
                  value={manufacturingDate}
                  onChangeText={setManufacturingDate}
                  placeholder="MM/YYYY"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    {
                      color: theme.textPrimary,
                      borderColor: theme.border,
                      backgroundColor: theme.surfaceElevated,
                    },
                  ]}
                />
              </View>
            </View>
          </Card>

          {/* Database-Assisted Candidate Reference (Strictly distinguished from OCR) */}
          {dbCandidates.length > 0 ? (
            <Card
              theme={theme}
              style={{
                borderColor: theme.nearMatchBorder,
                backgroundColor: theme.nearMatchBg,
                gap: SPACING.sm,
              }}
            >
              <Pressable
                onPress={() => setShowCandidates((v) => !v)}
                style={styles.rawHeader}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Database size={16} color={theme.nearMatch} />
                  <Text style={[styles.qualLabel, { color: theme.nearMatch }]}>
                    {t('review.dbCandidatesTitle', {
                      count: dbCandidates.length,
                      defaultValue: `Potential Alert Candidates (${dbCandidates.length})`,
                    })}
                  </Text>
                </View>
                {showCandidates ? (
                  <ChevronUp size={18} color={theme.nearMatch} />
                ) : (
                  <ChevronDown size={18} color={theme.nearMatch} />
                )}
              </Pressable>
              <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17 }}>
                {t(
                  'review.dbCandidatesNotice',
                  'Database reference only — not OCR. Compare your physical pack against these alerts before confirming.'
                )}
              </Text>
              {showCandidates
                ? dbCandidates.map((cand) => (
                    <View
                      key={cand.record.recordId}
                      style={[
                        styles.candRow,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                      ]}
                    >
                      <View style={styles.qualRow}>
                        <Text
                          style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary, flex: 1 }}
                          numberOfLines={2}
                        >
                          {cand.record.medicineName || 'Unnamed product'}
                        </Text>
                        <StatusBadge
                          label={cand.record.alertCategory}
                          tone="nearMatch"
                          theme={theme}
                        />
                      </View>
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                        {t('review.batchNumber')}: {cand.record.batchNumber || '—'}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                        {t('review.manufacturer')}: {cand.record.manufacturerName || 'Not listed'}
                      </Text>
                    </View>
                  ))
                : null}
            </Card>
          ) : null}

          <Card theme={theme}>
            <Pressable
              onPress={() => setShowRawOcr((v) => !v)}
              style={styles.rawHeader}
            >
              <Text style={[styles.qualLabel, { color: theme.textPrimary }]}>
                {t('review.rawOcr')}
              </Text>
              {showRawOcr ? (
                <ChevronUp size={18} color={theme.textSecondary} />
              ) : (
                <ChevronDown size={18} color={theme.textSecondary} />
              )}
            </Pressable>
            {showRawOcr ? (
              <Text style={[styles.rawText, { color: theme.textSecondary }]}>
                {initial?.rawOcrText || '(No OCR text extracted)'}
              </Text>
            ) : null}
          </Card>

          <View style={{ gap: SPACING.sm }}>
            <AppButton
              title={t('review.verifyNow')}
              onPress={() => void handleVerify()}
              loading={verifying}
              theme={theme}
              icon={<Check size={18} color={theme.white} />}
            />
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              {scanSession.imageUri ? (
                <AppButton
                  title={t('review.recrop', 'Recrop')}
                  onPress={() => {
                    void disposeOcrTempFiles(scanSession.tempUris);
                    router.replace({ pathname: '/(tabs)/scan', params: { recrop: '1' } });
                  }}
                  theme={theme}
                  variant="outline"
                  style={{ flex: 1 }}
                  icon={<Crop size={17} color={theme.primary} />}
                />
              ) : null}
              <AppButton
                title={t('review.rescan')}
                onPress={() => {
                  void disposeOcrTempFiles(scanSession.tempUris);
                  router.replace('/(tabs)/scan');
                }}
                theme={theme}
                variant="outline"
                style={{ flex: 1 }}
                icon={<RotateCcw size={17} color={theme.primary} />}
              />
            </View>
          </View>

          <DisclaimerBanner text={t('disclaimer.short')} theme={theme} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Expandable Full-Screen Image Inspection Modal */}
      <Modal
        visible={showImageModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowImageModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <SafeAreaView style={styles.modalSafe}>
            <Pressable
              onPress={() => setShowImageModal(false)}
              style={styles.modalCloseBtn}
              accessibilityRole="button"
              accessibilityLabel="Close image viewer"
            >
              <X size={24} color="#FFFFFF" />
            </Pressable>
            {displayImageUri ? (
              <Image
                source={{ uri: displayImageUri }}
                style={styles.modalImage}
                resizeMode="contain"
              />
            ) : null}
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  title: { fontSize: 21, fontWeight: '800' },
  subtitle: { fontSize: 13, lineHeight: 19 },
  preview: { width: '100%', height: 175, borderRadius: RADIUS.sm },
  zoomHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 6,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  qualRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  qualLabel: { fontSize: 14, fontWeight: '700' },
  warnRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  fieldHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
    gap: 8,
    flexWrap: 'wrap',
  },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    fontSize: 15,
    minHeight: 48,
  },
  datesContainer: { flexDirection: 'row', gap: SPACING.md },
  candRow: {
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    gap: 3,
  },
  rawHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 36,
  },
  rawText: { marginTop: SPACING.sm, fontSize: 12, fontFamily: 'monospace', lineHeight: 18 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSafe: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 20,
    right: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  modalImage: { width: '100%', height: '82%' },
});
