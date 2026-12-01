import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { createStyles as createFirstAidStyles } from './FirstAidScreen.styles';

const DIAL_SIZE = 220;
export const LEVEL_SIZE = 120;
export const BUBBLE_SIZE = 20;

/** The First aid screen's header and look, plus the dial, the readout, the level and the pressure rows. */
export const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  ...createFirstAidStyles(colors, shadows),
  dialWrap: { alignItems: 'center' as const, marginTop: SPACING.lg },
  // The pointer is fixed at the top; the ring under it turns so that its N points to north.
  pointer: { width: 0, height: 0, borderLeftWidth: 8, borderRightWidth: 8, borderTopWidth: 14,
    borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: colors.text },
  dial: {
    width: DIAL_SIZE, height: DIAL_SIZE, borderRadius: DIAL_SIZE / 2, borderWidth: 2, borderColor: colors.border,
    backgroundColor: colors.surface, alignItems: 'center' as const, marginTop: SPACING.xs,
  },
  tickNorth: { width: 3, height: 18, backgroundColor: colors.primary, marginTop: 2 },
  tickEast: { position: 'absolute' as const, backgroundColor: colors.textMuted, right: 2, top: DIAL_SIZE / 2 - 1, width: 14, height: 3 },
  tickSouth: { position: 'absolute' as const, backgroundColor: colors.textMuted, bottom: 2, left: DIAL_SIZE / 2 - 1, width: 3, height: 14 },
  tickWest: { position: 'absolute' as const, backgroundColor: colors.textMuted, left: 2, top: DIAL_SIZE / 2 - 1, width: 14, height: 3 },
  dialNorth: { ...TYPOGRAPHY.h2, color: colors.primary, marginTop: SPACING.xs },
  headingText: { ...TYPOGRAPHY.display, fontSize: 48, lineHeight: 60, color: colors.text, textAlign: 'center' as const, marginTop: SPACING.md },
  headingPoint: { ...TYPOGRAPHY.h1, color: colors.text, textAlign: 'center' as const },
  headingNote: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, textAlign: 'center' as const, marginTop: SPACING.xs },
  hint: { ...TYPOGRAPHY.body, color: colors.text, textAlign: 'center' as const, marginTop: SPACING.md },
  levelBox: {
    width: LEVEL_SIZE, height: LEVEL_SIZE, borderRadius: LEVEL_SIZE / 2, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, alignSelf: 'center' as const, marginTop: SPACING.md,
  },
  levelCrossH: { position: 'absolute' as const, left: 0, right: 0, top: LEVEL_SIZE / 2, height: 1, backgroundColor: colors.border },
  levelCrossV: { position: 'absolute' as const, top: 0, bottom: 0, left: LEVEL_SIZE / 2, width: 1, backgroundColor: colors.border },
  bubble: { position: 'absolute' as const, width: BUBBLE_SIZE, height: BUBBLE_SIZE, borderRadius: BUBBLE_SIZE / 2, backgroundColor: colors.primary },
  levelText: { ...TYPOGRAPHY.body, color: colors.text, textAlign: 'center' as const, marginTop: SPACING.sm },
  pressureValue: { ...TYPOGRAPHY.h1, color: colors.text, marginTop: SPACING.sm },
  warnRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, marginTop: SPACING.sm },
  warnText: { ...TYPOGRAPHY.body, color: colors.error, flex: 1 },
});
