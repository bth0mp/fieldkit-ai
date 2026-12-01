/**
 * The theme model + hook. Lives in its own module (not the theme barrel) so sibling modules like
 * useThemedStyles can import useTheme WITHOUT importing the barrel — the barrel re-exports both, and
 * a submodule importing the barrel that re-exports it back is an import cycle. The barrel only
 * re-exports; it never defines a symbol a sibling imports.
 */
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useAppStore } from '../stores/appStore';
import {
  COLORS_LIGHT,
  COLORS_DARK,
  COLORS_NIGHT,
  SHADOWS_LIGHT,
  SHADOWS_DARK,
  SHADOWS_NIGHT,
  createElevation,
} from './palettes';
import type { ThemeShadows } from './palettes';


export interface Theme {
  colors: typeof COLORS_LIGHT;
  shadows: ThemeShadows;
  elevation: ReturnType<typeof createElevation>;
  isDark: boolean;
}

/** Get theme for a given mode (non-hook, for use outside components) */
export function getTheme(mode: 'light' | 'dark' | 'night'): Theme {
  const isDark = mode !== 'light';
  const colors = { light: COLORS_LIGHT, dark: COLORS_DARK, night: COLORS_NIGHT }[mode];
  const shadows = { light: SHADOWS_LIGHT, dark: SHADOWS_DARK, night: SHADOWS_NIGHT }[mode];
  const elevation = createElevation(colors);
  return { colors, shadows, elevation, isDark };
}

/** Hook that returns the current theme based on appStore themeMode */
export function useTheme(): Theme {
  const themeMode = useAppStore((s) => s.themeMode);
  const systemScheme = useColorScheme();
  let resolvedMode: 'light' | 'dark' | 'night';
  if (themeMode === 'system') {
    resolvedMode = systemScheme === 'dark' ? 'dark' : 'light';
  } else {
    resolvedMode = themeMode;
  }
  return useMemo(() => getTheme(resolvedMode), [resolvedMode]);
}
