import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import {
  AlertOctagon,
  AlertTriangle,
  ClipboardPlus,
  ExternalLink,
  FileSearch,
  HelpCircle,
  Info,
  Share2,
  Volume2,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner, StatusBadge } from '../components/ui';
import { RADIUS, SPACING } from '../constants/theme';
import { addQuarantineLog } from '../database/db';
import { useThemePalette } from '../hooks/useThemePalette';
import { useAppStore } from '../store/useAppStore';
import { AlertCategory } from '../verification/types';

function formatCategoryLabel(category: AlertCategory): string {
  switch (category) {
    case 'SPURIOUS':
      return 'SPURIOUS MEDICINE ALERT';
    case 'CENTRAL_NSQ':
      return 'CENTRAL NSQ ALERT';
    case 'STATE_NSQ':
      return 'STATE NSQ ALERT';
    case 'REVISED_NSQ':
      return 'REVISED NSQ ALERT';
    default:
      return category;
  }
}

export default function ResultScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();

  const result = useAppStore((s) => s.scanSession.lastResult);
  const isOnline = useAppStore((s) => s.isOnline);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const language = useAppStore((s) => s.language);
  const [addingQuarantine, setAddingQuarantine] = useState(false);

  useEffect(() => {
    if (!result || !ttsEnabled) return;
    try {
      const langCode = language === 'hi' ? 'hi-IN' : language === 'mr' ? 'mr-IN' : 'en-IN';
      const spoken =
        result.outcome === 'MATCH'
          ? t('results.matchTitle')
          : result.outcome === 'NEAR_MATCH'
            ? t('results.nearMatchTitle')
            : result.outcome === 'INCOMPLETE'
              ? t('results.incompleteTitle')
              : t('results.notListedTitle');
      Speech.speak(spoken, { language: langCode });
    } catch {
      // Gracefully ignore missing TTS voice
    }
    return () => {
      try {
        void Speech.stop();
      } catch {
        // ignore
      }
    };
  }, [language, result, t, ttsEnabled]);

  if (!result) {
    return (
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={[styles.root, { backgroundColor: theme.background }]}
      >
        <View style={styles.emptyWrap}>
          <Text style={{ color: theme.textPrimary, fontSize: 16, fontWeight: '700' }}>
            {t('results.noSession', 'No verification result in active session.')}
          </Text>
          <AppButton
            title={t('home.scanMedicine')}
            onPress={() => router.replace('/(tabs)/scan')}
            theme={theme}
          />
        </View>
      </SafeAreaView>
    );
  }

  const candidate = result.primaryCandidate;
  const record = candidate?.record;
  const otherCandidates = result.candidates.slice(1);

  const themeBanner = {
    MATCH: {
      bg: theme.matchBg,
      border: theme.matchBorder,
      color: theme.match,
      tag: 'MATCH • ALERT LISTED',
      title: t('results.matchTitle'),
      subtitle: t('results.matchSubtitle'),
      icon: <AlertOctagon size={32} color={theme.match} />,
    },
    NEAR_MATCH: {
      bg: theme.nearMatchBg,
      border: theme.nearMatchBorder,
      color: theme.nearMatch,
      tag: 'NEAR MATCH • MANUAL CHECK',
      title: t('results.nearMatchTitle'),
      subtitle: t('results.nearMatchSubtitle'),
      icon: <AlertTriangle size={32} color={theme.nearMatch} />,
    },
    NOT_LISTED: {
      bg: theme.notListedBg,
      border: theme.notListedBorder,
      color: theme.notListed,
      tag: 'NOT LISTED IN DATABASE',
      title: t('results.notListedTitle'),
      subtitle: t('disclaimer.notListedNotice'),
      icon: <Info size={32} color={theme.notListed} />,
    },
    INCOMPLETE: {
      bg: theme.incompleteBg,
      border: theme.incomplete,
      color: theme.incomplete,
      tag: 'INCOMPLETE • REVIEW NEEDED',
      title: t('results.incompleteTitle'),
      subtitle: t('results.incompleteSubtitle'),
      icon: <HelpCircle size={32} color={theme.incomplete} />,
    },
  }[result.outcome];

  const handleOpenSourcePdf = async () => {
    if (!record?.sourcePdfUrl) return;
    if (!isOnline) {
      Alert.alert(t('status.offline'), t('results.offlinePdfWarning'));
      return;
    }
    try {
      await Linking.openURL(record.sourcePdfUrl);
    } catch {
      Alert.alert(
        t('results.errorTitle', 'Unable to open link'),
        t('results.pdfOpenError', 'Could not open the official source PDF on this device.')
      );
    }
  };

  const handleQuarantine = async () => {
    if (addingQuarantine) return;
    setAddingQuarantine(true);
    try {
      const med = record?.medicineName || result.extractedFields.medicineName || 'Unknown Medicine';
      const batch = record?.batchNumber || result.extractedFields.batchNumber || 'UNKNOWN';
      await addQuarantineLog({
        logUuid: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        medicineName: med,
        batchNumber: batch,
        manufacturerName: record?.manufacturerName || result.extractedFields.manufacturerName,
        quantity: '1 pack (review)',
        reason: `${result.outcome}: ${record?.failureReason || 'Flagged during MediRecall check'}`,
        reviewStatus: 'HELD_FOR_REVIEW',
        notes: `Dataset v${result.datasetMetadata.datasetVersion}`,
        linkedAlertRecordId: record?.recordId || null,
      });
      Alert.alert(
        t('quarantine.title'),
        t('quarantine.addedSuccess', 'Added to your local stock review log (separate from official records).')
      );
    } finally {
      setAddingQuarantine(false);
    }
  };

  const handleShare = async () => {
    if (!record) return;
    await Share.share({
      message: [
        `MediRecall Alert Verification (${result.outcome})`,
        `Medicine: ${record.medicineName || 'N/A'}`,
        `Batch: ${record.batchNumber || 'N/A'}`,
        `Manufacturer: ${record.manufacturerName || 'N/A'}`,
        `Category: ${record.alertCategory}`,
        `Reason: ${record.failureReason || 'N/A'}`,
        `Source: ${record.sourceDocumentTitle} (Page ${record.sourcePageNumber})`,
        `URL: ${record.sourcePdfUrl}`,
        `Dataset: v${result.datasetMetadata.datasetVersion}`,
        `Disclaimer: ${result.disclaimer}`,
      ].join('\n'),
    });
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.container}>
        {/* Primary Outcome Banner (Color + Icon + Text badge for accessibility) */}
        <Card
          theme={theme}
          style={{
            backgroundColor: themeBanner.bg,
            borderColor: themeBanner.border,
            borderWidth: 1.5,
            gap: SPACING.sm,
          }}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.outcomeTag, { color: themeBanner.color }]}>
              {themeBanner.tag}
            </Text>
            <Pressable
              onPress={() => {
                try {
                  Speech.speak(themeBanner.title);
                } catch {
                  // ignore
                }
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Speak verification result"
            >
              <Volume2 size={20} color={themeBanner.color} />
            </Pressable>
          </View>
          <View style={styles.bannerTop}>
            {themeBanner.icon}
            <View style={{ flex: 1 }}>
              <Text style={[styles.outcomeTitle, { color: themeBanner.color }]}>
                {themeBanner.title}
              </Text>
              <Text style={[styles.outcomeSub, { color: theme.textPrimary }]}>
                {themeBanner.subtitle}
              </Text>
            </View>
          </View>
          <Text style={[styles.timingLine, { color: theme.textSecondary }]}>
            {t('results.timings', {
              ocr: Math.round(result.ocrTimeMs),
              match: Math.round(result.matchTimeMs),
              total: Math.round(result.totalTimeMs),
            })}
          </Text>
        </Card>

        {/* MATCH Next Step */}
        {result.outcome === 'MATCH' ? (
          <Card theme={theme} style={{ borderColor: theme.matchBorder, gap: 6 }}>
            <Text style={[styles.actionAdvice, { color: theme.match }]}>
              {t('results.matchAction')}
            </Text>
          </Card>
        ) : null}

        {/* Manual Confirmation / Uncertainty Reasons */}
        {result.manualConfirmationReasons.length > 0 ? (
          <Card theme={theme} style={{ borderColor: theme.nearMatchBorder, gap: 6 }}>
            <Text style={[styles.sectionHead, { color: theme.nearMatch }]}>
              {t('review.manualRequired')}
            </Text>
            {result.manualConfirmationReasons.map((reason, idx) => (
              <Text key={idx} style={{ color: theme.textPrimary, fontSize: 13, lineHeight: 19 }}>
                • {reason}
              </Text>
            ))}
          </Card>
        ) : null}

        {/* Primary Alert Record Details when MATCH or NEAR_MATCH */}
        {record ? (
          <Card theme={theme} style={{ gap: SPACING.sm }}>
            <View style={styles.rowBetween}>
              <StatusBadge
                label={formatCategoryLabel(record.alertCategory)}
                tone={result.outcome === 'MATCH' ? 'match' : 'nearMatch'}
                theme={theme}
              />
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                {t('results.sourcePage', { page: record.sourcePageNumber })}
              </Text>
            </View>
            <Text style={[styles.medTitle, { color: theme.textPrimary }]}>
              {record.medicineName || 'N/A'}
            </Text>
            <InfoRow label={t('review.batchNumber')} value={record.batchNumber || 'N/A'} theme={theme} bold />
            <InfoRow label={t('review.manufacturer')} value={record.manufacturerName || 'Not specified'} theme={theme} />
            <InfoRow label={t('review.expiryDate')} value={record.expiryDate || 'Not specified'} theme={theme} />
            <InfoRow label={t('results.failureReason')} value={record.failureReason || 'Not specified'} theme={theme} />
            <InfoRow label={t('results.testingLab')} value={record.testingLab || 'Not specified'} theme={theme} />
            <InfoRow label={t('results.pubDate')} value={record.alertPublicationDate || 'N/A'} theme={theme} />
            <InfoRow label={t('results.sourceDocument')} value={record.sourceDocumentTitle} theme={theme} />
            <InfoRow label={t('status.datasetVersion')} value={`v${result.datasetMetadata.datasetVersion}`} theme={theme} />
          </Card>
        ) : null}

        {/* Field-by-field comparison for NEAR MATCH */}
        {candidate && result.outcome === 'NEAR_MATCH' ? (
          <Card theme={theme} style={{ gap: SPACING.sm }}>
            <Text style={[styles.sectionHead, { color: theme.textPrimary }]}>
              {t('results.fieldComparison')}
            </Text>
            {candidate.comparisons.map((cmp) => (
              <View key={cmp.field} style={[styles.cmpRow, { borderColor: theme.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontWeight: '700', fontSize: 13 }}>
                    {cmp.field}
                  </Text>
                  <StatusBadge
                    label={cmp.status}
                    tone={
                      cmp.status === 'MATCH'
                        ? 'primary'
                        : cmp.status === 'CONFLICT'
                          ? 'match'
                          : 'nearMatch'
                    }
                    theme={theme}
                  />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {t('results.scanned')}: {cmp.scannedValue || '—'}
                </Text>
                <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                  {t('results.official')}: {cmp.officialValue || '—'}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}

        {/* Additional Candidate Records when multiple candidates match or share a batch */}
        {otherCandidates.length > 0 ? (
          <Card theme={theme} style={{ gap: SPACING.sm }}>
            <Text style={[styles.sectionHead, { color: theme.textPrimary }]}>
              {t('results.otherCandidates', {
                count: otherCandidates.length,
                defaultValue: `Other Candidate Records (${otherCandidates.length})`,
              })}
            </Text>
            {otherCandidates.map((cand) => (
              <Pressable
                key={cand.record.recordId}
                onPress={() => router.push(`/alert/${cand.record.recordId}`)}
                style={[styles.altCandRow, { borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontWeight: '700', fontSize: 13, flex: 1 }}>
                    {cand.record.medicineName || 'N/A'}
                  </Text>
                  <StatusBadge label={cand.record.alertCategory} tone="nearMatch" theme={theme} />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {t('review.batchNumber')}: {cand.record.batchNumber || '—'} • {cand.record.manufacturerName || 'Manufacturer N/A'}
                </Text>
              </Pressable>
            ))}
          </Card>
        ) : null}

        {/* NOT LISTED or INCOMPLETE coverage context */}
        {result.outcome === 'NOT_LISTED' || result.outcome === 'INCOMPLETE' ? (
          <Card theme={theme} style={{ gap: 6 }}>
            <InfoRow
              label={t('review.batchNumber')}
              value={result.extractedFields.batchNumber || 'Not detected'}
              theme={theme}
              bold
            />
            <InfoRow
              label={t('review.medicineName')}
              value={result.extractedFields.medicineName || 'Not provided'}
              theme={theme}
            />
            <InfoRow
              label={t('status.datasetVersion')}
              value={`v${result.datasetMetadata.datasetVersion} (${result.datasetMetadata.recordCount} records)`}
              theme={theme}
            />
            <InfoRow
              label={t('status.coverage')}
              value={result.datasetMetadata.sourceCoverage}
              theme={theme}
            />
            <InfoRow
              label={t('status.lastUpdated')}
              value={result.datasetMetadata.lastSyncedAt}
              theme={theme}
            />
          </Card>
        ) : null}

        {/* Action Buttons */}
        <View style={{ gap: SPACING.sm }}>
          {record ? (
            <>
              <AppButton
                title={t('results.viewAlertDetails')}
                onPress={() => router.push(`/alert/${record.recordId}`)}
                theme={theme}
                variant="secondary"
                icon={<FileSearch size={18} color={theme.primary} />}
              />
              <AppButton
                title={t('results.openSourcePdf')}
                onPress={() => void handleOpenSourcePdf()}
                theme={theme}
                variant="outline"
                icon={<ExternalLink size={18} color={theme.primary} />}
              />
              <AppButton
                title={t('results.addToQuarantine')}
                onPress={() => void handleQuarantine()}
                loading={addingQuarantine}
                theme={theme}
                variant={result.outcome === 'MATCH' ? 'danger' : 'outline'}
                icon={
                  <ClipboardPlus
                    size={18}
                    color={result.outcome === 'MATCH' ? theme.white : theme.primary}
                  />
                }
              />
              <AppButton
                title={t('results.shareAlert')}
                onPress={() => void handleShare()}
                theme={theme}
                variant="outline"
                icon={<Share2 size={18} color={theme.primary} />}
              />
            </>
          ) : null}

          {result.needsManualConfirmation ? (
            <AppButton
              title={t('results.verifyAgain')}
              onPress={() => router.push('/review')}
              theme={theme}
              variant="secondary"
            />
          ) : null}

          <AppButton
            title={t('results.scanAnother')}
            onPress={() => router.replace('/(tabs)/scan')}
            theme={theme}
          />
        </View>

        <DisclaimerBanner text={result.disclaimer} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({
  label,
  value,
  theme,
  bold,
}: {
  label: string;
  value: string;
  theme: ReturnType<typeof useThemePalette>;
  bold?: boolean;
}) {
  return (
    <View style={{ marginTop: 4 }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>{label}</Text>
      <Text
        style={{
          fontSize: 14,
          fontWeight: bold ? '800' : '500',
          color: theme.textPrimary,
          marginTop: 1,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  emptyWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.xl, gap: SPACING.md },
  outcomeTag: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  bannerTop: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  outcomeTitle: { fontSize: 19, fontWeight: '800' },
  outcomeSub: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  timingLine: { fontSize: 12, marginTop: 4, fontWeight: '600' },
  actionAdvice: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  sectionHead: { fontSize: 15, fontWeight: '700' },
  medTitle: { fontSize: 17, fontWeight: '800', marginTop: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cmpRow: { borderTopWidth: 1, paddingTop: 8, gap: 3 },
  altCandRow: { borderWidth: 1, borderRadius: RADIUS.sm, padding: SPACING.sm, gap: 4 },
});
