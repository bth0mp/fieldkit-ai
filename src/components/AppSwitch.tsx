import React from 'react';
import { Switch, type SwitchProps } from 'react-native';
import { useTheme } from '../theme';

type Props = Omit<SwitchProps, 'trackColor' | 'thumbColor' | 'accessibilityLabel'> & {
  /** Names the setting it changes, for a screen reader: required, as for every switch in the app. */
  accessibilityLabel: string;
};

/**
 * A switch in the theme's colours, track and thumb both. Left to Android, the thumb is the platform's teal in
 * every theme, which also breaks the Night theme's red-only look.
 */
export const AppSwitch: React.FC<Props> = ({ accessibilityLabel, ...props }) => {
  const { colors } = useTheme();
  return (
    <Switch
      {...props}
      accessibilityLabel={accessibilityLabel}
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor={props.value ? colors.background : colors.textMuted}
      ios_backgroundColor={colors.border}
    />
  );
};
