import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { createStyles as createKiwixStyles } from './KiwixFilesScreen.styles';

/** The Guide library's header and look, plus the beat counter, the vibration row and the clock rows. */
export const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => {
  const base = createKiwixStyles(colors, shadows);
  return {
    ...base,
    note: { ...TYPOGRAPHY.body, color: colors.text, marginTop: SPACING.md },
    source: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xs },
    // The number to follow at a glance, in the largest type the app has.
    counter: { ...TYPOGRAPHY.display, fontSize: 72, lineHeight: 88, color: colors.text, textAlign: 'center' as const, marginTop: SPACING.lg },
    counterBreaths: { ...TYPOGRAPHY.display, fontSize: 48, lineHeight: 88, color: colors.primary, textAlign: 'center' as const, marginTop: SPACING.lg },
    // A full 44-high touch target.
    tapTarget: { minHeight: 44 },
    start: { marginTop: SPACING.md, minHeight: 44 },
    vibrateRow: {
      flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
      minHeight: 44, marginTop: SPACING.sm,
    },
    vibrateLabel: { ...TYPOGRAPHY.body, color: colors.text },
    clockRow: {
      flexDirection: 'row' as const, alignItems: 'center' as const, backgroundColor: colors.surface,
      borderRadius: 8, padding: SPACING.md, marginTop: SPACING.sm,
    },
    clockText: { flex: 1 },
    clockTitle: { ...TYPOGRAPHY.body, color: colors.text },
    clockMeta: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: SPACING.xs },
    footer: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xl, textAlign: 'center' as const },
  };
};
