import { useRouter } from 'expo-router';
import { ChevronRight, ClipboardList, Database, Info, Trash2 } from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, DisclaimerBanner } from '../../components/ui';
import { RADIUS, SPACING } from '../../constants/theme';
import { useThemePalette } from '../../hooks/useThemePalette';
import { SupportedLanguage } from '../../locales/i18n';
import { ThemePreference, useAppStore } from '../../store/useAppStore';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();

  const language = useAppStore((s) => s.language);
  const themePreference = useAppStore((s) => s.themePreference);
  const saveScanHistory = useAppStore((s) => s.saveScanHistory);
  const autoSync = useAppStore((s) => s.autoSync);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setThemePreference = useAppStore((s) => s.setThemePreference);
  const setSaveScanHistory = useAppStore((s) => s.setSaveScanHistory);
  const setAutoSync = useAppStore((s) => s.setAutoSync);
  const setTtsEnabled = useAppStore((s) => s.setTtsEnabled);
  const clearHistory = useAppStore((s) => s.clearHistory);

  const langs: Array<{ code: SupportedLanguage; label: string }> = [
    { code: 'en', label: 'English' },
    { code: 'hi', label: 'हिन्दी' },
    { code: 'mr', label: 'मराठी' },
  ];

  const themes: Array<{ code: ThemePreference; label: string }> = [
    { code: 'light', label: t('settings.themeLight') },
    { code: 'dark', label: t('settings.themeDark') },
    { code: 'system', label: t('settings.themeSystem') },
  ];

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>{t('settings.title')}</Text>

        {/* Language */}
        <Card theme={theme} style={{ gap: SPACING.sm }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            {t('settings.language')}
          </Text>
          <View style={styles.pillRow}>
            {langs.map((l) => {
              const active = language === l.code;
              return (
                <Pressable
                  key={l.code}
                  onPress={() => void setLanguage(l.code)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceElevated,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontWeight: '700', color: active ? theme.white : theme.textPrimary }}>
                    {l.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Theme */}
        <Card theme={theme} style={{ gap: SPACING.sm }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{t('settings.theme')}</Text>
          <View style={styles.pillRow}>
            {themes.map((th) => {
              const active = themePreference === th.code;
              return (
                <Pressable
                  key={th.code}
                  onPress={() => void setThemePreference(th.code)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceElevated,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontWeight: '700', color: active ? theme.white : theme.textPrimary }}>
                    {th.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Preferences */}
        <Card theme={theme} style={{ gap: SPACING.md }}>
          <ToggleRow
            label={t('settings.recordHistory')}
            value={saveScanHistory}
            onValueChange={(v) => void setSaveScanHistory(v)}
            theme={theme}
          />
          <ToggleRow
            label={t('settings.autoSync')}
            value={autoSync}
            onValueChange={(v) => void setAutoSync(v)}
            theme={theme}
          />
          <ToggleRow
            label={t('settings.ttsEnabled')}
            value={ttsEnabled}
            onValueChange={(v) => void setTtsEnabled(v)}
            theme={theme}
          />
        </Card>

        {/* Navigation Links */}
        <Card theme={theme} style={{ padding: 0, overflow: 'hidden' }}>
          <NavRow
            icon={<Database size={18} color={theme.primary} />}
            label={t('sync.title')}
            onPress={() => router.push('/sync')}
            theme={theme}
          />
          <NavRow
            icon={<ClipboardList size={18} color={theme.primary} />}
            label={t('quarantine.title')}
            onPress={() => router.push('/quarantine')}
            theme={theme}
          />
          <NavRow
            icon={<Info size={18} color={theme.primary} />}
            label={`${t('settings.about')} • ${t('settings.privacy')} • ${t('settings.help')}`}
            onPress={() => router.push('/about')}
            theme={theme}
          />
          <NavRow
            icon={<Trash2 size={18} color={theme.match} />}
            label={t('settings.clearHistory')}
            onPress={() =>
              Alert.alert(t('settings.clearHistory'), 'Erase all locally stored scan history?', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Clear',
                  style: 'destructive',
                  onPress: () => void clearHistory(),
                },
              ])
            }
            theme={theme}
            last
          />
        </Card>

        <DisclaimerBanner text={t('disclaimer.full')} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
  theme,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  theme: ReturnType<typeof useThemePalette>;
}) {
  return (
    <View style={styles.toggleRow}>
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: theme.textPrimary }}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.border, true: theme.primary }}
      />
    </View>
  );
}

function NavRow({
  icon,
  label,
  onPress,
  theme,
  last,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  theme: ReturnType<typeof useThemePalette>;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.navRow,
        !last && { borderBottomWidth: 1, borderBottomColor: theme.border },
      ]}
    >
      {icon}
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: theme.textPrimary }}>
        {label}
      </Text>
      <ChevronRight size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: '800' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  pill: {
    flexGrow: 1,
    minWidth: 86,
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 44 },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 15,
    minHeight: 52,
  },
});
