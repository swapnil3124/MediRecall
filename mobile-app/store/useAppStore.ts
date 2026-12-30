import { create } from 'zustand';
import {
  clearAllScanHistory,
  getAllPreferences,
  getDatasetMetadata,
  setPreference,
} from '../database/db';
import i18n, { SupportedLanguage } from '../locales/i18n';
import { DatasetMetadataSummary, ExtractedMedicineFields, VerificationResult } from '../verification/types';
import type { ImageQualityMetrics } from '../modules/medirecall-image-prep/src';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface ActiveScanSession {
  imageUri: string | null;
  workingOriginalUri: string | null;
  tempUris: string[];
  quality: ImageQualityMetrics | null;
  extractedFields: ExtractedMedicineFields | null;
  ocrTimeMs: number;
  lastResult: VerificationResult | null;
}

interface AppState {
  initialized: boolean;
  isOnline: boolean;
  language: SupportedLanguage;
  themePreference: ThemePreference;
  saveScanHistory: boolean;
  autoSync: boolean;
  ttsEnabled: boolean;
  onboardingCompleted: boolean;
  datasetMetadata: DatasetMetadataSummary;
  scanSession: ActiveScanSession;
  initializeApp: () => Promise<void>;
  refreshDatasetMetadata: () => Promise<void>;
  setIsOnline: (online: boolean) => void;
  setLanguage: (lang: SupportedLanguage) => Promise<void>;
  setThemePreference: (theme: ThemePreference) => Promise<void>;
  setSaveScanHistory: (enabled: boolean) => Promise<void>;
  setAutoSync: (enabled: boolean) => Promise<void>;
  setTtsEnabled: (enabled: boolean) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  clearHistory: () => Promise<void>;
  setScanSession: (partial: Partial<ActiveScanSession>) => void;
  resetScanSession: () => void;
}

const INITIAL_SESSION: ActiveScanSession = {
  imageUri: null,
  workingOriginalUri: null,
  tempUris: [],
  quality: null,
  extractedFields: null,
  ocrTimeMs: 0,
  lastResult: null,
};

export const useAppStore = create<AppState>((set) => ({
  initialized: false,
  isOnline: false,
  language: 'en',
  themePreference: 'light',
  saveScanHistory: true,
  autoSync: true,
  ttsEnabled: false,
  onboardingCompleted: false,
  datasetMetadata: {
    datasetVersion: '2025.05.1',
    sourceCoverage: 'CDSCO Offline Seed',
    lastSyncedAt: 'Bundled',
    recordCount: 0,
  },
  scanSession: INITIAL_SESSION,

  async initializeApp() {
    try {
      const [prefs, meta] = await Promise.all([getAllPreferences(), getDatasetMetadata()]);
      const lang = (prefs.language as SupportedLanguage) || 'en';
      if (['en', 'hi', 'mr'].includes(lang)) {
        await i18n.changeLanguage(lang);
      }
      set({
        initialized: true,
        language: ['en', 'hi', 'mr'].includes(lang) ? lang : 'en',
        themePreference: (prefs.theme as ThemePreference) || 'light',
        saveScanHistory: prefs.save_scan_history !== 'false',
        autoSync: prefs.auto_sync !== 'false',
        ttsEnabled: prefs.tts_enabled === 'true',
        onboardingCompleted: prefs.onboarding_completed === 'true',
        datasetMetadata: meta,
      });
    } catch (err) {
      console.error('Failed to initialize MediRecall store:', err);
      set({ initialized: true });
    }
  },

  async refreshDatasetMetadata() {
    const meta = await getDatasetMetadata();
    set({ datasetMetadata: meta });
  },

  setIsOnline(online) {
    set({ isOnline: online });
  },

  async setLanguage(lang) {
    await i18n.changeLanguage(lang);
    await setPreference('language', lang);
    set({ language: lang });
  },

  async setThemePreference(theme) {
    await setPreference('theme', theme);
    set({ themePreference: theme });
  },

  async setSaveScanHistory(enabled) {
    await setPreference('save_scan_history', String(enabled));
    set({ saveScanHistory: enabled });
  },

  async setAutoSync(enabled) {
    await setPreference('auto_sync', String(enabled));
    set({ autoSync: enabled });
  },

  async setTtsEnabled(enabled) {
    await setPreference('tts_enabled', String(enabled));
    set({ ttsEnabled: enabled });
  },

  async completeOnboarding() {
    await setPreference('onboarding_completed', 'true');
    set({ onboardingCompleted: true });
  },

  async clearHistory() {
    await clearAllScanHistory();
  },

  setScanSession(partial) {
    set((state) => ({
      scanSession: { ...state.scanSession, ...partial },
    }));
  },

  resetScanSession() {
    set({ scanSession: INITIAL_SESSION });
  },
}));
