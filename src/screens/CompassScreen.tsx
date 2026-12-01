import React, { useCallback, useSyncExternalStore } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { compassService } from '../features/compass/compassService';
import { headingText, type PressureTrend } from '../features/compass/pressureTrend';
import { createStyles, LEVEL_SIZE, BUBBLE_SIZE } from './CompassScreen.styles';

/** The level moves its ball over this many degrees of tilt either way; past it the ball stays at the edge. */
const LEVEL_RANGE_DEG = 15;
/** Within this many degrees of flat the phone counts as level. */
const FLAT_DEG = 1;
/** Accuracy 0 (unreliable) and 1 (low) both mean the compass needs calibrating. */
const LOW_ACCURACY = 1;

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
const signed = (v: number) => `${Math.round(v)}°`;

type Styles = ReturnType<typeof createStyles>;

const DIRECTION_LABEL = { rising: 'Rising', steady: 'Steady', falling: 'Falling' } as const;

/** The air pressure, its 3 hour trend, and the warning when it is falling fast. */
const PressureSection: React.FC<{ pressure: number | null; trend: PressureTrend | null; styles: Styles; errorColor: string }> = ({ pressure, trend, styles, errorColor }) => (
  <>
    <Text style={styles.sectionTitle} accessibilityRole="header">Air pressure</Text>
    {pressure !== null && <Text testID="compass-pressure" style={styles.pressureValue}>{`${pressure.toFixed(1)} hPa`}</Text>}
    {trend ? (
      <Text style={styles.note}>
        {`${DIRECTION_LABEL[trend.direction]}, ${trend.changeHPa > 0 ? '+' : ''}${trend.changeHPa.toFixed(1)} hPa in 3 h`}
      </Text>
    ) : (
      <Text style={styles.source}>The 3 hour trend shows after about an hour on this screen.</Text>
    )}
    {trend?.fallingFast && (
      <View style={styles.warnRow}>
        <Icon name="alert-triangle" size={18} color={errorColor} />
        <Text style={styles.warnText}>Pressure falling fast: weather may turn</Text>
      </View>
    )}
  </>
);

/**
 * A compass with a level, and the air pressure with its 3-hour trend, from the phone's sensors alone. The
 * sensors run only while the screen is in front. This screen shows what the service reports and holds no
 * sensor logic of its own.
 */
export const CompassScreen: React.FC = () => {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const s = useSyncExternalStore(compassService.subscribe, compassService.getState);

  useFocusEffect(useCallback(() => {
    compassService.open();
    return () => compassService.close();
  }, []));

  const o = s.orientation;
  const heading = o ? headingText(o.heading) : null;
  const flat = o ? Math.abs(o.pitch) < FLAT_DEG && Math.abs(o.roll) < FLAT_DEG : false;
  const reach = (LEVEL_SIZE - BUBBLE_SIZE) / 2;
  const bubbleLeft = reach + (o ? (clamp(o.roll, LEVEL_RANGE_DEG) / LEVEL_RANGE_DEG) * reach : 0);
  const bubbleTop = reach - (o ? (clamp(o.pitch, LEVEL_RANGE_DEG) / LEVEL_RANGE_DEG) * reach : 0);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton}
          accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">Compass</Text>
        <View style={styles.headerButton} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {s.ready && !s.hasCompass && (
          <Text style={styles.note}>This phone has no compass sensor.</Text>
        )}
        {s.hasCompass && (
          <>
            <View style={styles.dialWrap}>
              <View style={styles.pointer} />
              <View testID="compass-dial" style={[styles.dial, { transform: [{ rotate: `${-(o?.heading ?? 0)}deg` }] }]}>
                <View style={styles.tickNorth} />
                <Text style={styles.dialNorth}>N</Text>
                <View style={styles.tickEast} />
                <View style={styles.tickSouth} />
                <View style={styles.tickWest} />
              </View>
            </View>
            {heading && (
              <>
                <Text testID="compass-degrees" style={styles.headingText}>{`${heading.degrees}°`}</Text>
                <Text testID="compass-point" style={styles.headingPoint}>{heading.point}</Text>
                <Text style={styles.headingNote}>magnetic</Text>
              </>
            )}
            {o && o.accuracy <= LOW_ACCURACY && (
              <Text style={styles.hint} accessibilityLiveRegion="polite">Move the phone in a figure 8 to calibrate</Text>
            )}

            <Text style={styles.sectionTitle} accessibilityRole="header">Level</Text>
            <View style={styles.levelBox} testID="compass-level">
              <View style={styles.levelCrossH} />
              <View style={styles.levelCrossV} />
              <View style={[styles.bubble, { left: bubbleLeft, top: bubbleTop }]} />
            </View>
            {o && (
              <Text style={styles.levelText}>
                {flat ? 'Flat' : `Front to back ${signed(o.pitch)}, side to side ${signed(o.roll)}`}
              </Text>
            )}
          </>
        )}

        {s.ready && !s.hasBarometer && (
          <Text style={styles.note}>This phone has no barometer, so there is no air pressure reading.</Text>
        )}
        {s.hasBarometer && <PressureSection pressure={s.pressure} trend={s.trend} styles={styles} errorColor={colors.error} />}

        <Text style={styles.footer}>Works without a signal. Keep the phone away from magnets and metal.</Text>
      </ScrollView>
    </SafeAreaView>
  );
};
