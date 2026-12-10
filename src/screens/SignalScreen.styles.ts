import type { ThemeColors, ThemeShadows } from '../theme';
import { SIGNAL_COLORS } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { createStyles as createLibraryStyles } from './GuideLibraryScreen.styles';

/** The Guide library's header and look, plus the signal light and the controls under it. */
export const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  ...createLibraryStyles(colors, shadows),
  // As much of the screen as the controls leave: the bigger the light, the further it is seen.
  light: {
    flex: 1, margin: SPACING.lg, marginBottom: 0, borderRadius: 12, padding: SPACING.lg,
    alignItems: 'center' as const, justifyContent: 'center' as const,
  },
  lightSending: { flex: 1 },
  // Read on the unlit light, which is black in every theme.
  lightHint: { ...TYPOGRAPHY.body, color: SIGNAL_COLORS.lit, textAlign: 'center' as const },
  controls: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, paddingBottom: SPACING.lg },
  start: { minHeight: 44, marginTop: SPACING.sm },
  message: {
    ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8,
    paddingHorizontal: SPACING.md, minHeight: 44,
  },
  // What goes out, in letters and in Morse, so the person can check it before sending.
  sending: { ...TYPOGRAPHY.body, color: colors.text, marginTop: SPACING.sm },
  switchRow: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    minHeight: 44, marginTop: SPACING.sm,
  },
  switchLabel: { ...TYPOGRAPHY.body, color: colors.text },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: SPACING.sm },
  source: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xs },
});
