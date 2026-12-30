import { useColorScheme } from 'react-native';
import { DARK_THEME, LIGHT_THEME, ThemePalette } from '../constants/theme';
import { useAppStore } from '../store/useAppStore';

export function useThemePalette(): ThemePalette {
  const pref = useAppStore((s) => s.themePreference);
  const systemScheme = useColorScheme();
  if (pref === 'dark') return DARK_THEME;
  if (pref === 'light') return LIGHT_THEME;
  return systemScheme === 'dark' ? DARK_THEME : LIGHT_THEME;
}
