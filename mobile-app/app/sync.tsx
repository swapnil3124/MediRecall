import { RefreshCw } from 'lucide-react-native';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner, StatusBadge } from '../components/ui';
import { RADIUS, SPACING } from '../constants/theme';
import { useThemePalette } from '../hooks/useThemePalette';
import { useAppStore } from '../store/useAppStore';
import { synchronizeDataset, SyncStatusResult } from '../sync/datasetSync';

export default function SyncScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();

  const isOnline = useAppStore((s) => s.isOnline);
  const meta = useAppStore((s) => s.datasetMetadata);
  const refreshDatasetMetadata = useAppStore((s) => s.refreshDatasetMetadata);

  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [result, setResult] = useState<SyncStatusResult | null>(null);

  const handleSync = async () => {
    if (!isOnline) {
      setResult({
        status: 'NO_NETWORK',
        message: t('sync.offlineBlocked'),
        previousVersion: meta.datasetVersion,
      });
      return;
    }
    setSyncing(true);
    setProgress(0.05);
    setStage(t('sync.syncing'));
    try {
      const res = await synchronizeDataset({
        onProgress: (p, s) => {
          setProgress(p);
          setStage(s);
        },
      });
      setResult(res);
      await refreshDatasetMetadata();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>{t('sync.title')}</Text>

        <Card theme={theme} style={{ gap: SPACING.sm }}>
          <StatusBadge
            label={isOnline ? t('status.online') : t('status.offline')}
            tone={isOnline ? 'primary' : 'notListed'}
            theme={theme}
          />
          <Text style={[styles.metaHead, { color: theme.textPrimary }]}>
            {t('status.datasetVersion')}: v{meta.datasetVersion}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {t('status.recordsCount', { count: meta.recordCount })}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {t('status.coverage')}: {meta.sourceCoverage}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {t('status.lastUpdated')}: {meta.lastSyncedAt}
          </Text>
        </Card>

        {syncing ? (
          <Card theme={theme} style={{ gap: SPACING.sm }}>
            <Text style={{ color: theme.textPrimary, fontWeight: '600' }}>{stage}</Text>
            <View style={[styles.barTrack, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.barFill,
                  { backgroundColor: theme.primary, width: `${Math.round(progress * 100)}%` },
                ]}
              />
            </View>
          </Card>
        ) : null}

        {result ? (
          <Card
            theme={theme}
            style={{
              backgroundColor:
                result.status === 'UPDATED' || result.status === 'UP_TO_DATE'
                  ? theme.primaryLight
                  : theme.nearMatchBg,
              borderColor:
                result.status === 'UPDATED' || result.status === 'UP_TO_DATE'
                  ? theme.primary
                  : theme.nearMatchBorder,
            }}
          >
            <Text style={{ fontWeight: '700', color: theme.textPrimary, marginBottom: 4 }}>
              {result.status}
            </Text>
            <Text style={{ color: theme.textPrimary, fontSize: 13 }}>{result.message}</Text>
          </Card>
        ) : null}

        <AppButton
          title={t('sync.updateNow')}
          onPress={() => void handleSync()}
          loading={syncing}
          theme={theme}
          icon={<RefreshCw size={18} color={theme.white} />}
        />

        <DisclaimerBanner text={t('disclaimer.coverageWarning')} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: '800' },
  metaHead: { fontSize: 17, fontWeight: '700', marginTop: 4 },
  barTrack: { height: 8, borderRadius: RADIUS.full, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: RADIUS.full },
});
