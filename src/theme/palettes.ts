// Light and dark color palettes + shadow definitions

export type ThemeColors = typeof COLORS_LIGHT;

interface ShadowStyle {
  boxShadow: string;
}

export type ThemeShadows = {
  small: ShadowStyle;
  medium: ShadowStyle;
  large: ShadowStyle;
  glow: ShadowStyle;
};

// ── Light palette ──────────────────────────────────────────────────
export const COLORS_LIGHT = {
  // Primary accent
  primary: '#4F46E5',
  primaryDark: '#4338CA',
  primaryLight: '#818CF8',

  // Backgrounds
  background: '#FFFFFF',
  surface: '#F4F5F9',
  surfaceLight: '#E9EBF2',
  surfaceHover: '#DDE0EA',

  // Text hierarchy
  text: '#0A0B10',
  textSecondary: '#4E5261',
  textMuted: '#626777',
  textDisabled: '#7C8190',

  // Borders
  border: '#E3E5ED',
  borderLight: '#D1D4DF',
  borderFocus: '#4F46E5',

  // Semantic colors
  success: '#4E5261',
  warning: '#0A0B10',
  error: '#C41E1E',
  trending: '#A84C06',
  errorBackground: 'rgba(220, 38, 38, 0.10)',
  info: '#4E5261',

  // Special
  overlay: 'rgba(0, 0, 0, 0.4)',
  divider: '#E9EBF2',
};

// ── Dark palette ───────────────────────────────────────────────────
export const COLORS_DARK = {
  // Primary accent
  primary: '#818CF8',
  primaryDark: '#6366F1',
  primaryLight: '#A5B4FC',

  // Backgrounds
  background: '#0B0D12',
  surface: '#13151C',
  surfaceLight: '#1C1F28',
  surfaceHover: '#242833',

  // Text hierarchy
  text: '#FFFFFF',
  textSecondary: '#AEB2C0',
  textMuted: '#8A8F9F',
  textDisabled: '#70758A',

  // Borders
  border: '#1C1F28',
  borderLight: '#282C38',
  borderFocus: '#818CF8',

  // Semantic colors
  success: '#AEB2C0',
  warning: '#FFFFFF',
  error: '#E26A6A',
  trending: '#F59E0B',
  errorBackground: 'rgba(239, 68, 68, 0.15)',
  info: '#AEB2C0',

  // Special
  overlay: 'rgba(0, 0, 0, 0.7)',
  divider: '#181B23',
};

// ── Night palette (red on black, keeps night vision) ───────────────
// Every colour is a shade of red. Status colours differ by brightness; the icon or label tells them apart.
export const COLORS_NIGHT: ThemeColors = {
  // Primary accent
  primary: '#FF5555',
  primaryDark: '#C83030',
  primaryLight: '#FF7676',

  // Backgrounds
  background: '#000000',
  surface: '#120000',
  surfaceLight: '#1E0505',
  surfaceHover: '#2E0B0B',

  // Text hierarchy
  text: '#FF6060',
  textSecondary: '#EE4444',
  textMuted: '#E03E3E',
  textDisabled: '#B83030',

  // Borders
  border: '#3A0A0A',
  borderLight: '#4D1010',
  borderFocus: '#FF5555',

  // Semantic colors
  success: '#FF7878',
  warning: '#E24040',
  error: '#FF2828',
  trending: '#E24040',
  errorBackground: 'rgba(255, 40, 40, 0.18)',
  info: '#EE4444',

  // Special
  overlay: 'rgba(0, 0, 0, 0.85)',
  divider: '#2A0707',
};

// ── Sunlight palette (high contrast, for reading in bright light) ───
// Black on white with no pale greys: in direct sun the light theme's soft greys wash out. Borders are dark enough
// to see where a card or field ends, and the accent is a deep indigo that still reads as the app's colour.
export const COLORS_SUNLIGHT: ThemeColors = {
  // Primary accent
  primary: '#2A1FB8',
  primaryDark: '#1E168A',
  primaryLight: '#4F46E5',

  // Backgrounds
  background: '#FFFFFF',
  surface: '#F0F0F0',
  surfaceLight: '#E0E0E0',
  surfaceHover: '#D0D0D0',

  // Text hierarchy
  text: '#000000',
  textSecondary: '#141414',
  textMuted: '#2B2B2B',
  textDisabled: '#575757',

  // Borders
  border: '#575757',
  borderLight: '#3D3D3D',
  borderFocus: '#2A1FB8',

  // Semantic colors
  success: '#141414',
  warning: '#000000',
  error: '#A00000',
  trending: '#7A3300',
  errorBackground: 'rgba(160, 0, 0, 0.12)',
  info: '#141414',

  // Special
  overlay: 'rgba(0, 0, 0, 0.6)',
  divider: '#575757',
};

// ── Light shadows ────────────────────────────────────────────────────
// Uses CSS boxShadow (RN 0.76+ with New Architecture) for cross-platform
// shadow rendering. Works identically on iOS and Android.
export const SHADOWS_LIGHT: ThemeShadows = {
  small: {
    boxShadow: '0px 1px 8px 0px rgba(0,0,0,0.18)',
  },
  medium: {
    boxShadow: '0px 2px 10px 0px rgba(0,0,0,0.22)',
  },
  large: {
    boxShadow: '0px 4px 18px 0px rgba(0,0,0,0.35)',
  },
  glow: {
    boxShadow: '0px 0px 12px 0px rgba(79,70,229,0.25)',
  },
};

// ── Dark shadows (crisp white glow for depth) ───────────────────────
export const SHADOWS_DARK: ThemeShadows = {
  small: {
    boxShadow: '0px 0px 6px 0px rgba(255,255,255,0.18)',
  },
  medium: {
    boxShadow: '0px 0px 6px 0px rgba(255,255,255,0.20)',
  },
  large: {
    boxShadow: '0px 0px 10px 0px rgba(255,255,255,0.25)',
  },
  glow: {
    boxShadow: '0px 0px 8px 0px rgba(129,140,248,0.30)',
  },
};

// ── Night shadows (no white glow: it would break the red-only look) ──
export const SHADOWS_NIGHT: ThemeShadows = {
  small: { boxShadow: '0px 0px 6px 0px rgba(255,40,40,0.18)' },
  medium: { boxShadow: '0px 0px 6px 0px rgba(255,40,40,0.20)' },
  large: { boxShadow: '0px 0px 10px 0px rgba(255,40,40,0.25)' },
  glow: { boxShadow: '0px 0px 8px 0px rgba(255,85,85,0.30)' },
};

// ── Elevation factory ──────────────────────────────────────────────
export function createElevation(colors: ThemeColors) {
  return {
    level0: {
      backgroundColor: colors.background,
      borderWidth: 0,
      borderColor: 'transparent',
    },
    level1: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    level2: {
      backgroundColor: colors.surfaceLight,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    level3: {
      backgroundColor: `${colors.surface}F2`,
      borderTopWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 16,
      blur: {
        ios: { blurAmount: 10, blurType: colors.background === COLORS_LIGHT.background ? 'light' : 'dark' },
        android: { overlayColor: colors.overlay },
      },
    },
    level4: {
      backgroundColor: `${colors.surface}FA`,
      borderTopWidth: 1,
      borderColor: colors.primary,
      borderRadius: 16,
      blur: {
        ios: { blurAmount: 15, blurType: colors.background === COLORS_LIGHT.background ? 'light' : 'dark' },
        android: { overlayColor: colors.overlay },
      },
    },
    handle: {
      width: 40,
      height: 4,
      backgroundColor: colors.textMuted,
      borderRadius: 2,
      alignSelf: 'center' as const,
    },
  } as const;
}
