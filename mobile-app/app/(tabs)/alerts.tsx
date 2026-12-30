import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, EmptyState, SearchBar, StatusBadge } from '../../components/ui';
import { RADIUS, SPACING } from '../../constants/theme';
import { listAlerts } from '../../database/db';
import { useThemePalette } from '../../hooks/useThemePalette';
import { AlertCategory, AlertRecord } from '../../verification/types';

export default function AlertsLedgerScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AlertCategory | 'ALL'>('ALL');
  const [items, setItems] = useState<AlertRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadPage = useCallback(
    async (offset: number, reset: boolean) => {
      setLoading(true);
      try {
        const res = await listAlerts({
          search,
          category,
          limit: 25,
          offset,
        });
        setTotal(res.total);
        setItems((prev) => (reset ? res.items : [...prev, ...res.items]));
      } finally {
        setLoading(false);
      }
    },
    [category, search]
  );

  useFocusEffect(
    useCallback(() => {
      void loadPage(0, true);
    }, [loadPage])
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPage(0, true);
    }, 220);
    return () => clearTimeout(timer);
  }, [search, category, loadPage]);

  const filters: Array<{ label: string; value: AlertCategory | 'ALL' }> = [
    { label: t('alerts.all'), value: 'ALL' },
    { label: t('alerts.centralNsq'), value: 'CENTRAL_NSQ' },
    { label: t('alerts.stateNsq'), value: 'STATE_NSQ' },
    { label: t('alerts.spurious'), value: 'SPURIOUS' },
  ];

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>{t('alerts.title')}</Text>
        <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{total} records</Text>
      </View>

      <View style={styles.controls}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t('alerts.searchPlaceholder')}
          theme={theme}
        />
        <View style={styles.chips}>
          {filters.map((f) => {
            const active = category === f.value;
            return (
              <Pressable
                key={f.value}
                onPress={() => setCategory(f.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: active ? theme.white : theme.textPrimary,
                  }}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.recordId}
        contentContainerStyle={styles.listContent}
        onEndReached={() => {
          if (!loading && items.length < total) {
            void loadPage(items.length, false);
          }
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 32 }} />
          ) : (
            <EmptyState title={t('alerts.empty')} theme={theme} />
          )
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/alert/${item.recordId}`)}>
            <Card theme={theme} style={{ gap: 6 }}>
              <View style={styles.cardTop}>
                <StatusBadge
                  label={item.alertCategory}
                  tone={item.alertCategory === 'SPURIOUS' ? 'match' : 'nearMatch'}
                  theme={theme}
                />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {item.alertPublicationDate || ''}
                </Text>
              </View>
              <Text style={[styles.medName, { color: theme.textPrimary }]} numberOfLines={2}>
                {item.medicineName || 'Unknown Medicine'}
              </Text>
              <Text style={[styles.batchLine, { color: theme.primary }]}>
                Batch: {item.batchNumber || 'N/A'}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }} numberOfLines={1}>
                {item.manufacturerName || 'Manufacturer not specified'}
              </Text>
              {item.failureReason ? (
                <Text style={{ fontSize: 12, color: theme.textSecondary }} numberOfLines={2}>
                  {item.failureReason}
                </Text>
              ) : null}
            </Card>
          </Pressable>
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
    alignItems: 'baseline',
  },
  title: { fontSize: 22, fontWeight: '800' },
  controls: { padding: SPACING.lg, gap: SPACING.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  listContent: { paddingHorizontal: SPACING.lg, paddingBottom: 28, gap: SPACING.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  medName: { fontSize: 15, fontWeight: '700' },
  batchLine: { fontSize: 13, fontWeight: '700' },
});
