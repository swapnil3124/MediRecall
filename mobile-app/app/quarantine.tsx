import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useFocusEffect } from 'expo-router';
import { Plus, Share2, Trash2 } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, Card, DisclaimerBanner, EmptyState, StatusBadge } from '../components/ui';
import { RADIUS, SPACING } from '../constants/theme';
import {
  addQuarantineLog,
  deleteQuarantineLog,
  listQuarantineLogs,
  QuarantineLogEntry,
  updateQuarantineLogStatus,
} from '../database/db';
import { useThemePalette } from '../hooks/useThemePalette';

export default function QuarantineScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();

  const [items, setItems] = useState<QuarantineLogEntry[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [medicineName, setMedicineName] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setItems(await listQuarantineLogs());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const handleAdd = async () => {
    if (!medicineName.trim() || !batchNumber.trim()) {
      Alert.alert(t('quarantine.title'), 'Medicine name and batch number are required.');
      return;
    }
    await addQuarantineLog({
      logUuid: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      medicineName: medicineName.trim(),
      batchNumber: batchNumber.trim().toUpperCase(),
      manufacturerName: null,
      quantity: quantity.trim() || null,
      reason: reason.trim() || 'Held for pharmacist verification',
      reviewStatus: 'HELD_FOR_REVIEW',
      notes: notes.trim() || null,
      linkedAlertRecordId: null,
    });
    setMedicineName('');
    setBatchNumber('');
    setQuantity('');
    setReason('');
    setNotes('');
    setShowForm(false);
    void load();
  };

  const handleExportCsv = async () => {
    if (items.length === 0) {
      Alert.alert(t('quarantine.title'), t('quarantine.empty'));
      return;
    }
    const header = 'log_uuid,created_at,medicine_name,batch_number,quantity,reason,review_status,notes\n';
    const esc = (v: string | null) => `"${String(v || '').replace(/"/g, '""')}"`;
    const body = items
      .map((i) =>
        [
          esc(i.logUuid),
          esc(i.createdAt),
          esc(i.medicineName),
          esc(i.batchNumber),
          esc(i.quantity),
          esc(i.reason),
          esc(i.reviewStatus),
          esc(i.notes),
        ].join(',')
      )
      .join('\n');

    const csvFile = new File(Paths.cache, `medirecall_quarantine_${Date.now()}.csv`);
    csvFile.write(header + body);
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(csvFile.uri, { mimeType: 'text/csv', dialogTitle: 'Export Quarantine Log CSV' });
    } else {
      Alert.alert('CSV Saved', `Saved to ${csvFile.uri}`);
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
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.textPrimary, flex: 1 }]}>{t('quarantine.title')}</Text>
        <View style={styles.headerBtns}>
          <Pressable
            onPress={() => setShowForm((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={t('quarantine.addEntry')}
            style={[styles.iconBtn, { backgroundColor: theme.primary }]}
          >
            <Plus size={18} color={theme.white} />
          </Pressable>
          <Pressable
            onPress={() => void handleExportCsv()}
            accessibilityRole="button"
            accessibilityLabel={t('quarantine.exportCsv')}
            style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}
          >
            <Share2 size={18} color={theme.primary} />
          </Pressable>
        </View>
      </View>

      <View style={{ paddingHorizontal: SPACING.lg, marginBottom: SPACING.sm }}>
        <DisclaimerBanner text={t('quarantine.disclaimer')} theme={theme} />
      </View>

      {showForm ? (
        <View style={{ paddingHorizontal: SPACING.lg, marginBottom: SPACING.md }}>
          <Card theme={theme} style={{ gap: SPACING.sm }}>
            <TextInput
              value={medicineName}
              onChangeText={setMedicineName}
              placeholder={t('review.medicineName')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
            />
            <TextInput
              value={batchNumber}
              onChangeText={setBatchNumber}
              placeholder={t('review.batchNumber')}
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="characters"
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
            />
            <TextInput
              value={quantity}
              onChangeText={setQuantity}
              placeholder={t('quarantine.quantity')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
            />
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder={t('quarantine.reason')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
            />
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder={t('quarantine.notes')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
            />
            <AppButton title={t('quarantine.addEntry')} onPress={() => void handleAdd()} theme={theme} />
          </Card>
        </View>
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(i) => i.logUuid}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState title={t('quarantine.empty')} theme={theme} />}
        renderItem={({ item }) => (
          <Card theme={theme} style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <StatusBadge
                label={item.reviewStatus}
                tone={item.reviewStatus === 'HELD_FOR_REVIEW' ? 'match' : 'primary'}
                theme={theme}
              />
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                {item.createdAt.slice(0, 16).replace('T', ' ')}
              </Text>
            </View>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              {item.medicineName}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.primary }}>
              Batch: {item.batchNumber} {item.quantity ? `• Qty: ${item.quantity}` : ''}
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>{item.reason}</Text>
            {item.notes ? (
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>{item.notes}</Text>
            ) : null}
            <View style={styles.rowBetween}>
              <Pressable
                onPress={async () => {
                  const next =
                    item.reviewStatus === 'HELD_FOR_REVIEW' ? 'CLEARED_BY_STAFF' : 'HELD_FOR_REVIEW';
                  await updateQuarantineLogStatus(item.logUuid, next);
                  void load();
                }}
              >
                <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>
                  Toggle Status
                </Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await deleteQuarantineLog(item.logUuid);
                  void load();
                }}
              >
                <Trash2 size={16} color={theme.match} />
              </Pressable>
            </View>
          </Card>
        )}
      />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    padding: SPACING.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: { fontSize: 21, fontWeight: '800' },
  headerBtns: { flexDirection: 'row', gap: SPACING.sm },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 44,
  },
  list: { paddingHorizontal: SPACING.lg, paddingBottom: 28, gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
