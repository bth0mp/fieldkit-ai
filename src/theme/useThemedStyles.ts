import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from './useTheme';
import type { ThemeColors, ThemeShadows } from './palettes';

/**
 * Creates memoized StyleSheet from a factory that receives theme colors & shadows.
 * Re-computes when the palette changes: each theme has its own, so Dark to Night restyles too, not only light to dark.
 *
 * Usage:
 *   const styles = useThemedStyles(createStyles);
 *   ...
 *   const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({ ... });
 */
export function useThemedStyles<T extends StyleSheet.NamedStyles<T>>(
  factory: (colors: ThemeColors, shadows: ThemeShadows) => T,
): T {
  const { colors, shadows } = useTheme();
  return useMemo(
    () => StyleSheet.create(factory(colors, shadows)),
    // The factory is a module-level function; only the palette changes what it returns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colors, shadows],
  );
}
