/**
 * Short tones for the timing and signal aids (the CPR beat's click, the SOS signal's dots and dashes): one
 * react-native-audio-api oscillator per tone. The audio context is made the first time it is needed and kept for
 * the next tones; releaseTone suspends it so no output stream runs while no aid is on.
 */
import { AudioContext } from 'react-native-audio-api';
import logger from '../utils/logger';

const TONE_HZ = 1000;
const CLICK_SECONDS = 0.04;
/** How long a held tone takes to fade in and out, so it starts and ends without a pop. */
const EDGE_SECONDS = 0.005;

let context: AudioContext | null = null;

/** Stops the output stream the context opened for the tones. The next tone wakes it again. */
export function releaseTone(): void {
  if (!context) return;
  context.suspend().catch(e => logger.warn('[Tone] Could not pause the audio context:', e));
}

/**
 * Plays one tone now. `held` keeps it at full volume for `seconds`; otherwise it dies away over that time, as a
 * click. A phone that cannot play it just goes without the sound; whatever is timing carries on.
 */
function play(seconds: number, held: boolean): void {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(e => logger.warn('[Tone] Could not wake the audio context:', e));
    const now = context.currentTime;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = 'square';
    tone.frequency.value = TONE_HZ;
    if (held) {
      volume.gain.setValueAtTime(0.001, now);
      volume.gain.exponentialRampToValueAtTime(0.5, now + EDGE_SECONDS);
      volume.gain.setValueAtTime(0.5, now + seconds - EDGE_SECONDS);
    } else {
      volume.gain.setValueAtTime(0.5, now);
    }
    volume.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    tone.connect(volume);
    volume.connect(context.destination);
    tone.start(now);
    tone.stop(now + seconds + 0.01);
  } catch (e) {
    logger.warn('[Tone] Could not play a tone:', e);
  }
}

/** One very short click, as for a beat. */
export function playClick(): void {
  play(CLICK_SECONDS, false);
}

/** A steady tone `seconds` long, as for a Morse dot or dash. */
export function playTone(seconds: number): void {
  play(seconds, true);
}
