import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';

interface Props {
  count: number;
  onClose: () => void;
  onAll: () => void;
  onDelete: () => void;
}

/** The title row of a chat list while chats are being selected: close, how many, All and Delete. */
export const ChatSelectionHeader: React.FC<Props> = ({ count, onClose, onAll, onDelete }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const empty = count === 0;
  return (
    <View style={styles.header}>
      <TouchableOpacity style={styles.button} onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel selection">
        <Icon name="x" size={24} color={colors.text} />
      </TouchableOpacity>
      <Text style={styles.title}>{count} selected</Text>
      <TouchableOpacity style={styles.button} onPress={onAll} accessibilityRole="button" accessibilityLabel="Select all">
        <Text style={styles.buttonText}>All</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.button, empty && styles.disabled]}
        onPress={onDelete}
        disabled={empty}
        accessibilityRole="button"
        accessibilityLabel="Delete selected"
        accessibilityState={{ disabled: empty }}
      >
        <Icon name="trash-2" size={20} color={empty ? colors.textMuted : colors.error} />
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.small,
    zIndex: 1,
  },
  title: {
    ...TYPOGRAPHY.h2,
    color: colors.text,
    flex: 1,
  },
  button: {
    padding: SPACING.sm,
    marginLeft: SPACING.xs,
  },
  buttonText: {
    ...TYPOGRAPHY.body,
    color: colors.primary,
  },
  disabled: {
    opacity: 0.5,
  },
});
