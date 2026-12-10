/**
 * The CPR beat: a click 110 times a minute (inside the 100 to 120 the guide prints), counted 1 to 30, then a
 * 4 second pause for 2 breaths, then the next cycle. Owns the timers; the screen subscribes to its state and
 * sends Start, Stop and the vibration switch.
 */
import { Vibration } from 'react-native';
import { audioSessionManager } from '../../services/audioSessionManager';
import logger from '../../utils/logger';
import { playClick, releaseTone } from '../../services/tone';

const BEATS_PER_MINUTE = 110;
const BEAT_MS = 60000 / BEATS_PER_MINUTE;
const COMPRESSIONS = 30;
const BREATHS_MS = 4000;
const BUZZ_MS = 30;

export interface CprBeatState {
  running: boolean;
  /** The compression just given, 1 to 30; 0 before the first. */
  count: number;
  phase: 'push' | 'breaths';
  /** Whether each beat also buzzes the phone. */
  vibrate: boolean;
}

let state: CprBeatState = { running: false, count: 0, phase: 'push', vibrate: true };
const listeners = new Set<(s: CprBeatState) => void>();
let beatTimer: ReturnType<typeof setInterval> | null = null;
let breathsTimer: ReturnType<typeof setTimeout> | null = null;

function update(change: Partial<CprBeatState>): void {
  state = { ...state, ...change };
  listeners.forEach(fn => fn(state));
}

function clearTimers(): void {
  if (beatTimer) clearInterval(beatTimer);
  if (breathsTimer) clearTimeout(breathsTimer);
  beatTimer = null;
  breathsTimer = null;
}

function beat(count: number): void {
  update({ count, phase: 'push' });
  playClick();
  if (state.vibrate) Vibration.vibrate(BUZZ_MS);
}

/** Compression 1 now, then one a beat, until the 30th is followed by the pause for breaths. */
function startCycle(): void {
  beat(1);
  beatTimer = setInterval(() => {
    if (state.count < COMPRESSIONS) {
      beat(state.count + 1);
      return;
    }
    clearTimers();
    update({ phase: 'breaths' });
    breathsTimer = setTimeout(startCycle, BREATHS_MS);
  }, BEAT_MS);
}

export const cprBeat = {
  start(): void {
    if (state.running) return;
    clearTimers();
    update({ running: true });
    audioSessionManager.ensurePlayback().catch(e => logger.warn('[FirstAid] Could not ready the audio session:', e));
    startCycle();
  },

  stop(): void {
    clearTimers();
    releaseTone();
    update({ running: false, count: 0, phase: 'push' });
  },

  subscribe(fn: (s: CprBeatState) => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },

  /** The state as it is now, for a screen that opens while the beat is going. */
  getState: (): CprBeatState => state,

  setVibrate(on: boolean): void {
    update({ vibrate: on });
  },
};
