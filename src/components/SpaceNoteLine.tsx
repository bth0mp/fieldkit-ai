import React from 'react';
import { Text } from 'react-native';
import { useThemedStyles, useTheme } from '../theme';
import { createStyles } from './ModelCard.styles';

/** One warning line when a file does not fit in the free storage, e.g. "Needs 2.9 GB, 1.2 GB free". */
export const SpaceNoteLine: React.FC<{ note?: string; testID?: string }> = ({ note, testID }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  if (!note) return null;
  return <Text style={[styles.statsLine, { color: colors.warning }]} testID={`${testID}-space-note`}>{note}</Text>;
};
