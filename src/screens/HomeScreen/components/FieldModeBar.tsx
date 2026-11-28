import React, { useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { usePowerState, useBatteryLevel } from 'react-native-device-info';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { TYPOGRAPHY, SPACING } from '../../../constants';
import { useAppStore } from '../../../stores';
import { fieldModeService, useFieldModeDismissed } from '../../../services/fieldMode';

type Props = { onOpenSettings: () => void };

/**
 * Field mode on Home: a chip while it is on, or the offer to turn it on when the battery is low. The phone's
 * power state is read here (the device boundary); fieldModeService decides what to show and keeps Not now.
 */
export const FieldModeBar: React.FC<Props> = ({ onOpenSettings }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const state = usePowerState();
  // usePowerState updates only when charging or the battery saver changes, so the level hook gives the fresher level.
  const level = useBatteryLevel();
  const batteryLevel = typeof level === 'number' && level >= 0 ? level : state.batteryLevel;
  const power = useMemo(() => ({ ...state, batteryLevel }), [state, batteryLevel]);
  const on = useAppStore((s) => s.settings.fieldMode === true);
  const dismissed = useFieldModeDismissed();

  useEffect(() => { fieldModeService.notePower(power); }, [power]);

  if (on) {
    return (
      <TouchableOpacity
        testID="field-mode-chip"
        style={styles.chip}
        onPress={onOpenSettings}
        accessibilityRole="button"
        accessibilityLabel="Field mode is on. Open Settings"
      >
        <Icon name="battery-charging" size={14} color={colors.primary} />
        <Text style={styles.chipText}>Field mode</Text>
      </TouchableOpacity>
    );
  }
  const message = fieldModeService.suggestionFor(power, dismissed);
  if (!message) return null;
  return (
    <View testID="field-mode-banner" style={styles.banner}>
      <Text style={styles.bannerText}>{message}</Text>
      <View style={styles.actions}>
        <TouchableOpacity onPress={() => fieldModeService.dismissSuggestion(power)} style={styles.action} accessibilityRole="button" accessibilityLabel="Not now">
          <Text style={styles.actionText}>Not now</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => fieldModeService.set(true)} style={styles.action} accessibilityRole="button" accessibilityLabel="Turn on">
          <Text style={[styles.actionText, styles.actionPrimary]}>Turn on</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  chip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    gap: SPACING.xs,
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
  },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  banner: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bannerText: { ...TYPOGRAPHY.body, color: colors.text },
  actions: { flexDirection: 'row' as const, justifyContent: 'flex-end' as const, gap: SPACING.sm, marginTop: SPACING.sm },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center' as const, paddingHorizontal: SPACING.md },
  actionText: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  actionPrimary: { color: colors.primary },
});
