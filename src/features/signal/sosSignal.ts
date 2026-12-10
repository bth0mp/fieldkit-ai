/**
 * The signal: the phone sends SOS (... --- ...), or a short message the person types, in Morse over and over,
 * by its screen and, when switched on, by sound and vibration. The marks follow International Morse timing
 * (ITU-R M.1677-1, as the Morse card puts it): a dash lasts three dots, one dot of silence separates the marks of
 * a letter, three separate letters and seven separate words. SOS is sent as one run, with no letter gaps, and
 * seven dots of silence end each run. Owns the timers; the screen subscribes to its state and sends Start, Stop,
 * the message and the two switches.
 */
import { Vibration } from 'react-native';
import { audioSessionManager } from '../../services/audioSessionManager';
import { MORSE_CODES } from '../../services/tools/spellTools';
import { playTone, releaseTone } from '../../services/tone';
import logger from '../../utils/logger';

/** One dot. Slow enough to read by eye from a distance, as a light signal must be. */
const DOT_MS = 240;
const SOS = '...---...';
const LETTER_GAP_DOTS = 3;
const WORD_GAP_DOTS = 7;
const RUN_GAP_DOTS = 7;
/** Long enough for a name or a short word or two; a light signal is slow. */
export const MAX_MESSAGE_CHARS = 30;

const MORSE = new Map(MORSE_CODES);

export interface SosSignalState {
  running: boolean;
  /** Whether a mark is being sent right now: the screen is lit and any tone sounds. */
  lit: boolean;
  /** Whether each mark also sounds a tone. */
  sound: boolean;
  /** Whether each mark also buzzes the phone. */
  vibrate: boolean;
  /** What is sent instead of SOS; empty sends SOS. */
  message: string;
}

/** A message as it is sent: each word's characters that have a Morse code, with their codes. Empty is SOS. */
export function morseOf(message: string): { text: string; code: string; leftOut: string[] } {
  const leftOut = new Set<string>();
  const words = message.toUpperCase().split(/\s+/).filter(Boolean).map(word => [...word].filter(char => {
    if (MORSE.has(char)) return true;
    leftOut.add(char);
    return false;
  })).filter(word => word.length > 0);
  // Typed SOS is the distress signal too, sent as one run.
  if (words.length === 0 || (words.length === 1 && words[0].join('') === 'SOS')) return { text: 'SOS', code: SOS, leftOut: [...leftOut] };
  return {
    text: words.map(word => word.join('')).join(' '),
    code: words.map(word => word.map(char => MORSE.get(char)).join(' ')).join(' / '),
    leftOut: [...leftOut],
  };
}

/** On and off times, in dots, for one run: mark, gap, mark, gap... ending with the gap after the run. */
function timelineOf(message: string): number[] {
  const { code } = morseOf(message);
  // SOS is one run with no letter gaps; a message keeps its letter and word gaps.
  const words = code === SOS ? [[SOS]] : code.split(' / ').map(word => word.split(' '));
  const steps: number[] = [];
  words.forEach((letters, w) => letters.forEach((letter, l) => [...letter].forEach((mark, m) => {
    steps.push(mark === '.' ? 1 : 3);
    if (m < letter.length - 1) steps.push(1);
    else if (l < letters.length - 1) steps.push(LETTER_GAP_DOTS);
    else if (w < words.length - 1) steps.push(WORD_GAP_DOTS);
    else steps.push(RUN_GAP_DOTS);
  })));
  return steps;
}

let state: SosSignalState = { running: false, lit: false, sound: true, vibrate: false, message: '' };
const listeners = new Set<(s: SosSignalState) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let timeline = timelineOf('');

function update(change: Partial<SosSignalState>): void {
  state = { ...state, ...change };
  listeners.forEach(fn => fn(state));
}

/**
 * Send step `index` of the run (even steps are marks, odd ones the silence after), then schedule the next. A
 * message changed while sending is picked up at the start of the next run, so no run is sent half and half.
 */
function step(index: number): void {
  if (index === 0) timeline = timelineOf(state.message);
  const ms = timeline[index] * DOT_MS;
  const mark = index % 2 === 0;
  update({ lit: mark });
  if (mark && state.sound) playTone(ms / 1000);
  if (mark && state.vibrate) Vibration.vibrate(ms);
  timer = setTimeout(() => step((index + 1) % timeline.length), ms);
}

export const sosSignal = {
  start(): void {
    if (state.running) return;
    update({ running: true });
    if (state.sound) audioSessionManager.ensurePlayback().catch(e => logger.warn('[Signal] Could not ready the audio session:', e));
    step(0);
  },

  stop(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    Vibration.cancel();
    releaseTone();
    update({ running: false, lit: false });
  },

  subscribe(fn: (s: SosSignalState) => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },

  getState(): SosSignalState {
    return state;
  },

  /** Takes effect from the next mark. */
  setSound(sound: boolean): void {
    if (sound && state.running) audioSessionManager.ensurePlayback().catch(e => logger.warn('[Signal] Could not ready the audio session:', e));
    update({ sound });
  },

  /** Takes effect from the next mark. */
  setVibrate(vibrate: boolean): void {
    if (!vibrate) Vibration.cancel();
    update({ vibrate });
  },

  /** Takes effect from the next run. Longer text is cut to MAX_MESSAGE_CHARS. */
  setMessage(message: string): void {
    update({ message: message.slice(0, MAX_MESSAGE_CHARS) });
  },
};
