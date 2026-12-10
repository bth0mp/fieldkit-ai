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
  // Sending, the light runs edge to edge: the controls sit on their own strip, so a lit light has an edge in
  // the light theme too.
  controlsSending: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  start: { minHeight: 44 },
  switchRow: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    minHeight: 44, marginTop: SPACING.sm,
  },
  switchLabel: { ...TYPOGRAPHY.body, color: colors.text },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: SPACING.sm },
  source: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xs },
});
