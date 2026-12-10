import React, { useCallback, useSyncExternalStore } from 'react';
import { View, Text, TextInput, TouchableOpacity, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { SIGNAL_COLORS, useTheme, useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { MAX_MESSAGE_CHARS, morseOf, sosSignal } from '../features/signal/sosSignal';
import { setKeepScreenOn } from '../services/screenAwake';
import { createStyles } from './SignalScreen.styles';

/**
 * Sends SOS with the phone: the light area flashes ... --- ... and, when switched on, a tone and the vibrator
 * follow it. The screen stays on while it sends, and leaving the screen stops it. The signal is owned by
 * sosSignal: this screen shows its state and passes on taps.
 */
export const SignalScreen: React.FC = () => {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const signal = useSyncExternalStore(sosSignal.subscribe, sosSignal.getState);

  // Leaving the screen, by going back or by another screen opening over it, ends the signal.
  useFocusEffect(useCallback(() => () => sosSignal.stop(), []));

  useFocusEffect(useCallback(() => {
    if (!signal.running) return undefined;
    setKeepScreenOn(true);
    return () => setKeepScreenOn(false);
  }, [signal.running]));

  const lightColor = signal.lit ? SIGNAL_COLORS.lit : SIGNAL_COLORS.unlit;
  const sending = morseOf(signal.message);
  const isSos = sending.text === 'SOS';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton}
          accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">SOS signal</Text>
        <View style={styles.headerButton} />
      </View>
      {/* While it sends, the light takes the whole width and everything the controls leave: the bigger, the further
          it is seen. Stopped, it is a framed panel with the hint in it. */}
      <View testID="signal-light" style={[signal.running ? styles.lightSending : styles.light, { backgroundColor: lightColor }]}
        accessibilityLabel={signal.running ? `Signal light, sending ${sending.text}` : 'Signal light, off'}>
        {!signal.running && (
          <Text style={styles.lightHint}>Turn the screen brightness all the way up, then point the screen at who you want to see it.</Text>
        )}
      </View>
      <View style={[styles.controls, signal.running && styles.controlsSending]}>
        <TextInput testID="signal-message" style={styles.message} value={signal.message} onChangeText={sosSignal.setMessage}
          placeholder="Message (empty sends SOS)" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Message to send in Morse. Empty sends SOS" maxLength={MAX_MESSAGE_CHARS}
          autoCapitalize="characters" autoCorrect={false} />
        <Text testID="signal-sending" style={styles.sending} accessibilityLabel={`Sends ${sending.text}`}>
          {`${sending.text}  ${sending.code}`}
        </Text>
        {sending.leftOut.length > 0 && (
          <Text style={styles.source}>{`Morse has no code for ${sending.leftOut.join(' ')}, so it is left out.`}</Text>
        )}
        <Button title={signal.running ? 'Stop' : isSos ? 'Send SOS' : 'Send message'} variant={signal.running ? 'outline' : 'primary'}
          style={styles.start} testID="signal-toggle"
          accessibilityLabel={signal.running ? `Stop sending ${sending.text}` : isSos ? 'Send SOS' : 'Send message'}
          onPress={() => (signal.running ? sosSignal.stop() : sosSignal.start())} />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Sound</Text>
          <Switch value={signal.sound} onValueChange={sosSignal.setSound} accessibilityLabel="Sound the signal"
            testID="signal-sound" trackColor={{ true: colors.primary, false: colors.border }} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Vibrate</Text>
          <Switch value={signal.vibrate} onValueChange={sosSignal.setVibrate} accessibilityLabel="Vibrate with the signal"
            testID="signal-vibrate" trackColor={{ true: colors.primary, false: colors.border }} />
        </View>
        {!signal.running && (
          <>
            {/* Android pauses JS timers while the app is in the background, so the signal cannot keep going. */}
            <Text style={styles.note}>The signal stops while you're in another app.</Text>
            <Text style={styles.note}>Use it only when you need help: a false distress signal sends rescuers out.</Text>
            <Text style={styles.source}>SOS in International Morse code, ITU-R M.1677-1</Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
};
