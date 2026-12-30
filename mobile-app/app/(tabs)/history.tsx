import { useFocusEffect, useRouter } from 'expo-router';
import { RefreshCw, Trash2 } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, EmptyState, SearchBar, StatusBadge } from '../../components/ui';
import { RADIUS, SPACING } from '../../constants/theme';
import {
  clearAllScanHistory,
  deleteScanHistoryItem,
  listScanHistory,
  ScanHistoryEntry,
  sqliteCandidateProvider,
} from '../../database/db';
import { useThemePalette } from '../../hooks/useThemePalette';
import { useAppStore } from '../../store/useAppStore';
import { verifyMedicine } from '../../verification/engine';

export default function ScanHistoryScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();

  const saveHistory = useAppStore((s) => s.saveScanHistory);
  const datasetMetadata = useAppStore((s) => s.datasetMetadata);
  const setScanSession = useAppStore((s) => s.setScanSession);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [items, setItems] = useState<ScanHistoryEntry[]>([]);

  const load = useCallback(async () => {
    const rows = await listScanHistory(search, filter);
    setItems(rows);
  }, [search, filter]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const handleRecheck = async (entry: ScanHistoryEntry) => {
    const fields = {
      medicineName: entry.medicineName,
      batchNumber: entry.batchNumber,
      manufacturerName: entry.manufacturerName,
      expiryDate: entry.expiryDate,
      manufacturingDate: null,
      strength: null,
      dosageForm: null,
      rawOcrText: entry.rawOcrText || '',
      imageQualityStatus: 'MANUAL' as const,
      manualCorrected: entry.manualCorrected,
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
    router.push('/result');
  };

  const handleDelete = async (scanUuid: string) => {
    await deleteScanHistoryItem(scanUuid);
    void load();
  };

  const handleClearAll = () => {
    Alert.alert(t('history.clearAll'), 'Delete all locally stored scan history?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await clearAllScanHistory();
          void load();
        },
      },
    ]);
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>{t('history.title')}</Text>
        {items.length > 0 ? (
          <Pressable onPress={handleClearAll}>
            <Text style={{ color: theme.match, fontWeight: '700', fontSize: 13 }}>
              {t('history.clearAll')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {!saveHistory ? (
        <View style={{ paddingHorizontal: SPACING.lg }}>
          <Card theme={theme} style={{ backgroundColor: theme.nearMatchBg, borderColor: theme.nearMatchBorder }}>
            <Text style={{ color: theme.nearMatch, fontSize: 13 }}>{t('history.disabledNotice')}</Text>
          </Card>
        </View>
      ) : null}

      <View style={styles.controls}>
        <SearchBar
          value={search}
          onChangeText={(val) => {
            setSearch(val);
            void listScanHistory(val, filter).then(setItems);
          }}
          placeholder={t('alerts.searchPlaceholder')}
          theme={theme}
        />
        <View style={styles.chips}>
          {['ALL', 'MATCH', 'NEAR_MATCH', 'NOT_LISTED', 'INCOMPLETE'].map((f) => {
            const active = filter === f;
            return (
              <Pressable
                key={f}
                onPress={() => {
                  setFilter(f);
                  void listScanHistory(search, f).then(setItems);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: active ? theme.white : theme.textPrimary }}>
                  {f}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.scanUuid}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState title={t('history.empty')} theme={theme} />}
        renderItem={({ item }) => (
          <Card theme={theme} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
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
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                v{item.datasetVersion} • {item.scannedAt.slice(0, 16).replace('T', ' ')}
              </Text>
            </View>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              {item.medicineName || 'Unknown Medicine'}
            </Text>
            <Text style={{ fontSize: 13, color: theme.textSecondary }}>
              Batch: {item.batchNumber || 'N/A'} • {Math.round(item.totalTimeMs)} ms
            </Text>
            <View style={styles.itemActions}>
              <AppButton
                title={t('history.recheck')}
                onPress={() => void handleRecheck(item)}
                theme={theme}
                variant="secondary"
                style={{ flex: 1, minHeight: 44, paddingVertical: 8 }}
                icon={<RefreshCw size={14} color={theme.primary} />}
              />
              <Pressable
                onPress={() => void handleDelete(item.scanUuid)}
                style={[styles.delBtn, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={t('history.delete')}
              >
                <Trash2 size={18} color={theme.match} />
              </Pressable>
            </View>
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontSize: 22, fontWeight: '800' },
  controls: { padding: SPACING.lg, gap: SPACING.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  list: { paddingHorizontal: SPACING.lg, paddingBottom: 28, gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: 4 },
  delBtn: {
    width: 48,
    height: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
