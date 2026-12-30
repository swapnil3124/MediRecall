export interface ThemePalette {
  mode: 'light' | 'dark';
  primary: string;
  primaryDark: string;
  primaryLight: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  match: string;
  matchBg: string;
  matchBorder: string;
  nearMatch: string;
  nearMatchBg: string;
  nearMatchBorder: string;
  notListed: string;
  notListedBg: string;
  notListedBorder: string;
  incomplete: string;
  incompleteBg: string;
  white: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  primary: '#087F5B',
  primaryDark: '#065F46',
  primaryLight: '#E6F4EF',
  background: '#F5F7F6',
  surface: '#FFFFFF',
  surfaceElevated: '#F8FAF9',
  textPrimary: '#14231E',
  textSecondary: '#64748B',
  border: '#E2E8E5',
  match: '#DC2626',
  matchBg: '#FEF2F2',
  matchBorder: '#FECACA',
  nearMatch: '#B45309',
  nearMatchBg: '#FFFBEB',
  nearMatchBorder: '#FDE68A',
  notListed: '#475569',
  notListedBg: '#F1F5F9',
  notListedBorder: '#CBD5E1',
  incomplete: '#6D28D9',
  incompleteBg: '#F5F3FF',
  white: '#FFFFFF',
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  primary: '#10B981',
  primaryDark: '#059669',
  primaryLight: '#064E3B',
  background: '#0F172A',
  surface: '#1E293B',
  surfaceElevated: '#273549',
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  border: '#334155',
  match: '#EF4444',
  matchBg: '#450A0A',
  matchBorder: '#991B1B',
  nearMatch: '#F59E0B',
  nearMatchBg: '#451A03',
  nearMatchBorder: '#92400E',
  notListed: '#94A3B8',
  notListedBg: '#1E293B',
  notListedBorder: '#475569',
  incomplete: '#A78BFA',
  incompleteBg: '#2E1065',
  white: '#FFFFFF',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;
