/**
 * The Compass screen's state: the heading, the level, and the air pressure with its 3-hour trend. Owns the
 * sensor subscriptions and the pressure history. The sensors run only between open() and close() (the screen
 * calls them as it gains and loses focus), and pressure is read once every 15 minutes while it is open: there
 * is no background service, so the history only grows while the app is on the Compass screen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sensors, type Orientation } from '../../services/sensors';
import logger from '../../utils/logger';
import { computeTrend, trimHistory, SAMPLE_EVERY_MS, type PressureSample, type PressureTrend } from './pressureTrend';

const HISTORY_KEY = '@fieldkit/pressure-history';
/** A reading this soon after the last one is shown, but not added to the history. */
const MIN_GAP_MS = 5 * 60_000;

export interface CompassState {
  /** False until the phone has said which sensors it has. */
  ready: boolean;
  hasCompass: boolean;
  hasBarometer: boolean;
  orientation: Orientation | null;
  /** The latest pressure reading in hPa. */
  pressure: number | null;
  trend: PressureTrend | null;
}

const initial: CompassState = { ready: false, hasCompass: false, hasBarometer: false, orientation: null, pressure: null, trend: null };

let state: CompassState = initial;
const listeners = new Set<(s: CompassState) => void>();
let history: PressureSample[] = [];
let stopOrientation: (() => void) | null = null;
let sampleTimer: ReturnType<typeof setInterval> | null = null;
/** Changes with every open and close, so a call that finishes after the screen has gone does nothing. */
let session = 0;

function update(change: Partial<CompassState>): void {
  state = { ...state, ...change };
  listeners.forEach(fn => fn(state));
}

async function loadHistory(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    const saved: unknown = raw ? JSON.parse(raw) : [];
    history = Array.isArray(saved)
      ? trimHistory(saved.filter((s): s is PressureSample => typeof s?.t === 'number' && typeof s?.hPa === 'number'), Date.now())
      : [];
  } catch (e) {
    logger.warn('[Compass] Could not read the pressure history:', e);
    history = [];
  }
}

async function takeSample(mine: number): Promise<void> {
  try {
    const hPa = await sensors.readPressure();
    if (mine !== session) return;
    const now = Date.now();
    const last = history[history.length - 1];
    if (!last || now - last.t >= MIN_GAP_MS) {
      history = trimHistory([...history, { t: now, hPa }], now);
      AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(history)).catch(e => logger.warn('[Compass] Could not save the pressure history:', e));
    }
    update({ pressure: hPa, trend: computeTrend(history, now) });
  } catch (e) {
    logger.warn('[Compass] No pressure reading:', e);
  }
}

export const compassService = {
  /** Starts the compass and, on a phone with a barometer, the pressure sampling. */
  async open(): Promise<void> {
    compassService.close();
    const mine = session;
    const { compass, barometer } = await sensors.getAvailability().catch(() => ({ compass: false, barometer: false }));
    if (mine !== session) return;
    update({ ready: true, hasCompass: compass, hasBarometer: barometer });
    if (compass) stopOrientation = sensors.watchOrientation(orientation => update({ orientation }));
    if (!barometer) return;
    await loadHistory();
    if (mine !== session) return;
    update({ trend: computeTrend(history, Date.now()) });
    sampleTimer = setInterval(() => { takeSample(mine); }, SAMPLE_EVERY_MS);
    await takeSample(mine);
  },

  close(): void {
    session++;
    stopOrientation?.();
    stopOrientation = null;
    if (sampleTimer) clearInterval(sampleTimer);
    sampleTimer = null;
    update({ orientation: null });
  },

  subscribe(fn: (s: CompassState) => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },

  getState: (): CompassState => state,
};
