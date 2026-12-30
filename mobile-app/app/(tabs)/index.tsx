import { useFocusEffect, useRouter } from 'expo-router';
import {
  Camera,
  ClipboardList,
  Database,
  FileWarning,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AppButton,
  Card,
  DisclaimerBanner,
  MediRecallLogo,
  SectionHeader,
  StatusBadge,
} from '../../components/ui';
import { RADIUS, SPACING } from '../../constants/theme';
import { listScanHistory, ScanHistoryEntry } from '../../database/db';
import { useThemePalette } from '../../hooks/useThemePalette';
import { useAppStore } from '../../store/useAppStore';

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();
  const { width: windowW } = useWindowDimensions();
  const tileWidth = Math.floor((windowW - SPACING.lg * 2 - SPACING.md) / 2);

  const isOnline = useAppStore((s) => s.isOnline);
  const meta = useAppStore((s) => s.datasetMetadata);
  const saveScanHistory = useAppStore((s) => s.saveScanHistory);
  const refreshDatasetMetadata = useAppStore((s) => s.refreshDatasetMetadata);
  const [recentScans, setRecentScans] = useState<ScanHistoryEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      void refreshDatasetMetadata();
      if (saveScanHistory) {
        void listScanHistory().then((rows) => setRecentScans(rows.slice(0, 3)));
      } else {
        setRecentScans([]);
      }
    }, [refreshDatasetMetadata, saveScanHistory])
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header & Connectivity Status */}
        <View style={styles.headerRow}>
          <View style={[styles.brandRow, { flex: 1 }]}>
            <MediRecallLogo size={42} primary={theme.primary} />
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.brandTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                {t('appName')}
              </Text>
              <Text style={[styles.brandTagline, { color: theme.primary }]} numberOfLines={1}>
                {t('tagline')}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.connPill,
              {
                backgroundColor: isOnline ? theme.primaryLight : theme.surfaceElevated,
                borderColor: isOnline ? theme.primary : theme.border,
              },
            ]}
          >
            {isOnline ? (
              <Wifi size={14} color={theme.primary} />
            ) : (
              <WifiOff size={14} color={theme.textSecondary} />
            )}
            <Text
              style={[
                styles.connText,
                { color: isOnline ? theme.primary : theme.textSecondary },
              ]}
              numberOfLines={1}
            >
              {isOnline ? t('status.online') : t('status.offline')}
            </Text>
          </View>
        </View>

        {/* Primary Scan Hero Card */}
        <Card theme={theme} style={[styles.heroCard, { borderColor: theme.primary }]}>
          <View style={styles.heroHeader}>
            <StatusBadge label={t('status.offlineReady')} tone="primary" theme={theme} />
            <Text style={[styles.versionLabel, { color: theme.textSecondary }]}>
              v{meta.datasetVersion}
            </Text>
          </View>
          <Text style={[styles.heroHeading, { color: theme.textPrimary }]}>
            {t('home.scanMedicine')}
          </Text>
          <Text style={[styles.heroSub, { color: theme.textSecondary }]}>
            {t('home.scanSubtitle')}
          </Text>
          <AppButton
            title={t('home.scanMedicine')}
            onPress={() => router.push('/(tabs)/scan')}
            theme={theme}
            icon={<Camera size={20} color={theme.white} />}
          />
        </Card>

        {/* Quick Actions Grid */}
        <View style={styles.grid}>
          <Pressable
            onPress={() => router.push('/manual-search')}
            accessibilityRole="button"
            style={[
              styles.tile,
              { width: tileWidth, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Search size={22} color={theme.primary} />
            <Text style={[styles.tileTitle, { color: theme.textPrimary }]}>
              {t('home.manualSearch')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(tabs)/alerts')}
            accessibilityRole="button"
            style={[
              styles.tile,
              { width: tileWidth, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <FileWarning size={22} color={theme.primary} />
            <Text style={[styles.tileTitle, { color: theme.textPrimary }]}>
              {t('home.browseAlerts')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/quarantine')}
            accessibilityRole="button"
            style={[
              styles.tile,
              { width: tileWidth, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <ClipboardList size={22} color={theme.primary} />
            <Text style={[styles.tileTitle, { color: theme.textPrimary }]}>
              {t('home.quarantineLog')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/sync')}
            accessibilityRole="button"
            style={[
              styles.tile,
              { width: tileWidth, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <RefreshCw size={22} color={theme.primary} />
            <Text style={[styles.tileTitle, { color: theme.textPrimary }]}>
              {t('home.syncDatabase')}
            </Text>
          </Pressable>
        </View>

        {/* Database Metadata Card */}
        <Card theme={theme}>
          <View style={styles.metaRow}>
            <Database size={18} color={theme.primary} />
            <Text style={[styles.metaTitle, { color: theme.textPrimary }]}>
              {t('status.recordsCount', { count: meta.recordCount })}
            </Text>
          </View>
          <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
            {t('status.coverage')}: {meta.sourceCoverage}
          </Text>
          <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
            {t('status.lastUpdated')}: {meta.lastSyncedAt.slice(0, 19).replace('T', ' ')}
          </Text>
        </Card>

        {/* Recent Scans */}
        {saveScanHistory ? (
          <View>
            <SectionHeader
              title={t('home.recentScans')}
              actionLabel={recentScans.length > 0 ? t('tabs.history') : undefined}
              onAction={() => router.push('/(tabs)/history')}
              theme={theme}
            />
            {recentScans.length === 0 ? (
              <Card theme={theme}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  {t('home.noRecentScans')}
                </Text>
              </Card>
            ) : (
              <View style={{ gap: SPACING.sm }}>
                {recentScans.map((item) => (
                  <Card key={item.scanUuid} theme={theme} style={{ padding: SPACING.md }}>
                    <View style={styles.recentRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.recentMed, { color: theme.textPrimary }]} numberOfLines={1}>
                          {item.medicineName || 'Unknown Medicine'}
                        </Text>
                        <Text style={[styles.recentBatch, { color: theme.textSecondary }]}>
                          Batch: {item.batchNumber || 'N/A'} • {Math.round(item.totalTimeMs)} ms
                        </Text>
                      </View>
                      <StatusBadge
                        label={item.verificationOutcome}
                        tone={
                          item.verificationOutcome === 'MATCH'
                            ? 'match'
                            : item.verificationOutcome === 'NEAR_MATCH'
                              ? 'nearMatch'
                              : item.verificationOutcome === 'INCOMPLETE'
                                ? 'incomplete'
                                : 'notListed'
                        }
                        theme={theme}
                      />
                    </View>
                  </Card>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {/* Result Categories Guide */}
        <Card theme={theme} style={{ gap: SPACING.sm }}>
          <Text style={[styles.guideHeading, { color: theme.textPrimary }]}>
            {t('home.outcomesGuideTitle')}
          </Text>
          <View style={styles.guideItem}>
            <StatusBadge label="MATCH" tone="match" theme={theme} />
            <Text style={[styles.guideText, { color: theme.textSecondary }]}>
              {t('home.matchBrief')}
            </Text>
          </View>
          <View style={styles.guideItem}>
            <StatusBadge label="NEAR MATCH" tone="nearMatch" theme={theme} />
            <Text style={[styles.guideText, { color: theme.textSecondary }]}>
              {t('home.nearMatchBrief')}
            </Text>
          </View>
          <View style={styles.guideItem}>
            <StatusBadge label="NOT LISTED" tone="notListed" theme={theme} />
            <Text style={[styles.guideText, { color: theme.textSecondary }]}>
              {t('home.notListedBrief')}
            </Text>
          </View>
        </Card>

        <DisclaimerBanner text={t('disclaimer.full')} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 32 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  brandTitle: { fontSize: 20, fontWeight: '800' },
  brandTagline: { fontSize: 12, fontWeight: '700' },
  connPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  connText: { fontSize: 12, fontWeight: '600' },
  heroCard: { gap: SPACING.md, borderWidth: 1.5 },
  heroHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  versionLabel: { fontSize: 12, fontWeight: '600' },
  heroHeading: { fontSize: 20, fontWeight: '800' },
  heroSub: { fontSize: 14, lineHeight: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  tile: {
    width: '47.5%',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  tileTitle: { fontSize: 14, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: 6 },
  metaTitle: { fontSize: 15, fontWeight: '700' },
  metaLine: { fontSize: 13, marginTop: 2 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  recentMed: { fontSize: 14, fontWeight: '700' },
  recentBatch: { fontSize: 12, marginTop: 2 },
  guideHeading: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  guideItem: { gap: 4, marginBottom: 4 },
  guideText: { fontSize: 12, lineHeight: 17 },
});
