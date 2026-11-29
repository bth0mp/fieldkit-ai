import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { liveWords } from '../../services/speech/liveWords';
import { useThemedStyles } from '../../theme';
import { createStyles } from './styles';

/**
 * The words whisper has heard so far, beside the mic while it records. Settled words are in the
 * primary text colour, the newest guess is lighter; the box is clipped to three lines and anchored at the bottom, so the newest words stay in view
 * as the text grows (a head ellipsis does not work with several lines on Android).
 */
export const LivePreview: React.FC<{
  /** Shown as a guess while the service has no live words yet. */
  fallbackText?: string;
}> = ({ fallbackText }) => {
  const styles = useThemedStyles(createStyles);
  const [live, setLive] = useState(() => liveWords.get());
  useEffect(() => liveWords.subscribe(setLive), []);
  const words = live.settled || live.guess ? live : { settled: '', guess: fallbackText ?? '' };
  if (!words.settled && !words.guess) return null;

  return (
    <View style={styles.partialResultContainer}>
      <View testID="live-words-clip" style={styles.partialResultClip}>
      <Text testID="live-words" accessibilityLiveRegion="polite" style={styles.partialResultText}>
        {words.settled ? <Text testID="live-settled" style={styles.partialResultSettled}>{words.settled}</Text> : null}
        {words.settled && words.guess ? ' ' : null}
        {words.guess ? <Text testID="live-guess" style={styles.partialResultGuess}>{words.guess}</Text> : null}
      </Text>
      </View>
    </View>
  );
};
