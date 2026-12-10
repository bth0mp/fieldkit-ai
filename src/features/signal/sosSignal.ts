/**
 * The SOS signal: the phone sends ... --- ... over and over, by its screen and, when switched on, by sound and
 * vibration. The marks follow International Morse timing (ITU-R M.1677-1, as the Morse card puts it): a dash
 * lasts three dots and one dot of silence separates the marks. SOS is sent as one run, with no letter gaps, and
 * seven dots of silence end each run. Owns the timers; the screen subscribes to its state and sends Start, Stop
 * and the two switches.
 */
import { Vibration } from 'react-native';
import { audioSessionManager } from '../../services/audioSessionManager';
import { playTone, releaseTone } from '../../services/tone';
import logger from '../../utils/logger';

/** One dot. Slow enough to read by eye from a distance, as a light signal must be. */
const DOT_MS = 240;
const SOS = '...---...';
const RUN_GAP_DOTS = 7;

export interface SosSignalState {
  running: boolean;
  /** Whether a mark is being sent right now: the screen is lit and any tone sounds. */
  lit: boolean;
  /** Whether each mark also sounds a tone. */
  sound: boolean;
  /** Whether each mark also buzzes the phone. */
  vibrate: boolean;
}

/** On and off times, in dots, for one run of SOS: mark, gap, mark, gap... ending with the gap after the run. */
function sosTimeline(): number[] {
  const steps: number[] = [];
  [...SOS].forEach((mark, i) => {
    steps.push(mark === '.' ? 1 : 3);
    steps.push(i === SOS.length - 1 ? RUN_GAP_DOTS : 1);
  });
  return steps;
}

const TIMELINE = sosTimeline();

let state: SosSignalState = { running: false, lit: false, sound: true, vibrate: false };
const listeners = new Set<(s: SosSignalState) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function update(change: Partial<SosSignalState>): void {
  state = { ...state, ...change };
  listeners.forEach(fn => fn(state));
}

/** Send step `index` of the run (even steps are marks, odd ones the silence after), then schedule the next. */
function step(index: number): void {
  const ms = TIMELINE[index] * DOT_MS;
  const mark = index % 2 === 0;
  update({ lit: mark });
  if (mark && state.sound) playTone(ms / 1000);
  if (mark && state.vibrate) Vibration.vibrate(ms);
  timer = setTimeout(() => step((index + 1) % TIMELINE.length), ms);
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
};
