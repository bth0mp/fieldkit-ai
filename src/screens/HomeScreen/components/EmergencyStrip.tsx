import React from 'react';
import { View } from 'react-native';
import { Button } from '../../../components';
import { useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { SPACING } from '../../../constants';

type Props = {
  onFirstAid: () => void;
  onSignals: () => void;
  onAsk: () => void;
};

/** Always at the top of Home, and not one of the cards Edit home can hide: the three things needed in an emergency. */
export const EmergencyStrip: React.FC<Props> = ({ onFirstAid, onSignals, onAsk }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View testID="emergency-strip" style={styles.row}>
      <Button
        testID="emergency-first-aid"
        title="First aid"
        variant="outline"
        size="small"
        style={{ ...styles.button, ...styles.danger }}
        textStyle={styles.dangerText}
        onPress={onFirstAid}
      />
      <Button testID="emergency-signals" title="Signals" variant="outline" size="small" style={styles.button} onPress={onSignals} />
      <Button testID="emergency-ask" title="Ask" variant="outline" size="small" style={styles.button} onPress={onAsk} />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  row: { flexDirection: 'row' as const, gap: SPACING.sm, marginBottom: SPACING.md },
  button: { flex: 1 },
  danger: { borderColor: colors.error },
  dangerText: { color: colors.error },
});
