import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { View, Text, TouchableOpacity, Switch, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { CustomAlert, showAlert, hideAlert, initialAlertState, type AlertState } from '../components/CustomAlert';
import { cprBeat } from '../features/firstAid/cprBeat';
import { elapsedText, onAtText, useTourniquetClocks, type TourniquetClock } from '../features/firstAid/tourniquetClocks';
import { setKeepScreenOn } from '../services/screenAwake';
import { createStyles } from './FirstAidScreen.styles';

/** How often "12 min ago" is worked out again while the screen is open. */
const CLOCK_TICK_MS = 15000;

/**
 * Two timing aids for first aid: a CPR beat to push to, and a clock for each tourniquet. The screen stays on
 * while it is open, and the beat stops when the person leaves it. Both aids are owned elsewhere: this screen
 * shows their state and passes on taps.
 */
export const FirstAidScreen: React.FC = () => {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const beat = useSyncExternalStore(cprBeat.subscribe, cprBeat.getState);
  const clocks = useTourniquetClocks(s => s.clocks);
  const [now, setNow] = useState(Date.now());
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);

  // Leaving the screen, by going back or by another screen opening over it, ends the beat.
  useFocusEffect(useCallback(() => () => cprBeat.stop(), []));

  // The screen stays awake, and the "min ago" text is worked out again, only while a clock or the beat is running.
  const timing = beat.running || clocks.length > 0;
  useFocusEffect(useCallback(() => {
    if (!timing) return undefined;
    setKeepScreenOn(true);
    return () => setKeepScreenOn(false);
  }, [timing]));

  useEffect(() => {
    if (clocks.length === 0) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, [clocks.length]);

  const askToRemove = (clock: TourniquetClock) => setAlertState(showAlert(
    `Remove tourniquet ${clock.label}?`, 'This only removes the clock.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => useTourniquetClocks.getState().remove(clock.id) },
    ],
  ));

  const breaths = beat.phase === 'breaths';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton}
          accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">First aid</Text>
        <View style={styles.headerButton} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle} accessibilityRole="header">CPR beat</Text>
        <Text style={styles.note}>Push at 100 to 120 a minute. Alone: 30 pushes, then 2 breaths.</Text>
        <Text style={styles.source}>Source: ATP 4-02.11 (March 2026), para 6-45</Text>
        {/* The count changes 110 times a minute, so a screen reader is not told each one: it is only told when
            the count gives way to the breaths. */}
        <Text testID="first-aid-count" style={breaths ? styles.counterBreaths : styles.counter}
          accessibilityLiveRegion={breaths ? 'polite' : 'none'}
          importantForAccessibility={breaths || !beat.running ? 'yes' : 'no'}>
          {breaths ? '2 breaths' : String(beat.count)}
        </Text>
        <Button title={beat.running ? 'Stop' : 'Start'} variant={beat.running ? 'outline' : 'primary'} style={styles.start}
          testID="first-aid-beat-toggle" accessibilityLabel={beat.running ? 'Stop the CPR beat' : 'Start the CPR beat'}
          onPress={() => (beat.running ? cprBeat.stop() : cprBeat.start())} />
        {/* Android pauses JS timers while the app is in the background, so the beat cannot keep going. */}
        <Text style={styles.source}>The beat stops while you're in another app.</Text>
        <View style={styles.vibrateRow}>
          <Text style={styles.vibrateLabel}>Vibrate</Text>
          <Switch value={beat.vibrate} onValueChange={cprBeat.setVibrate} accessibilityLabel="Vibrate with each beat"
            testID="first-aid-vibrate" trackColor={{ true: colors.primary, false: colors.border }} />
        </View>

        <Text style={styles.sectionTitle} accessibilityRole="header">Tourniquets</Text>
        <Text style={styles.note}>Mark each tourniquet site with the time it went on.</Text>
        <Text style={styles.source}>Source: ATP 4-02.11, para 7-14</Text>
        <Button title="Tourniquet on" variant="outline" style={styles.start} testID="first-aid-tourniquet-on"
          onPress={() => useTourniquetClocks.getState().add()} />
        {clocks.map(clock => (
          <View key={clock.id} style={styles.clockRow} testID={`first-aid-clock-${clock.label}`}>
            <View style={styles.clockText}>
              <Text style={styles.clockTitle}>{`Tourniquet ${clock.label}`}</Text>
              <Text style={styles.clockMeta}>{onAtText(clock.appliedAt)}</Text>
              <Text style={styles.clockMeta}>{elapsedText(clock.appliedAt, now)}</Text>
            </View>
            <TouchableOpacity style={styles.removeButton} onPress={() => askToRemove(clock)}
              accessibilityRole="button" accessibilityLabel={`Remove tourniquet ${clock.label}`}>
              <Icon name="x" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        ))}

        <Text style={styles.footer}>A timing aid. It does not replace first aid training.</Text>
      </ScrollView>
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
    </SafeAreaView>
  );
};
