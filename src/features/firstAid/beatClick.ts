/**
 * The click of the CPR beat: a very short tone from one react-native-audio-api oscillator per beat. The audio
 * context is made the first time it is needed and kept for the next beats; Stop suspends it so no output stream runs while the beat is off.
 */
import { AudioContext } from 'react-native-audio-api';
import logger from '../../utils/logger';

const TONE_HZ = 1000;
const CLICK_SECONDS = 0.04;

let context: AudioContext | null = null;

/** Stops the output stream the context opened for the clicks. The next click wakes it again. */
export function releaseClick(): void {
  if (!context) return;
  context.suspend().catch(e => logger.warn('[FirstAid] Could not pause the audio context:', e));
}

/** Plays one click now. A phone that cannot play it just goes without the sound; the count carries on. */
export function playClick(): void {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(e => logger.warn('[FirstAid] Could not wake the audio context:', e));
    const now = context.currentTime;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = 'square';
    tone.frequency.value = TONE_HZ;
    volume.gain.setValueAtTime(0.5, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + CLICK_SECONDS);
    tone.connect(volume);
    volume.connect(context.destination);
    tone.start(now);
    tone.stop(now + CLICK_SECONDS + 0.01);
  } catch (e) {
    logger.warn('[FirstAid] Could not play the beat click:', e);
  }
}
