/**
 * The maths behind the Compass screen: which way a heading points, and where the air pressure is heading.
 * Pure functions, no sensors and no storage.
 */

export interface PressureSample { t: number; hPa: number }
type TrendDirection = 'rising' | 'steady' | 'falling';
export interface PressureTrend {
  direction: TrendDirection;
  /** The change over 3 hours in hPa, worked out from the samples (scaled up when they cover less than 3 hours). */
  changeHPa: number;
  /** Falling by more than 3 hPa in 3 hours. */
  fallingFast: boolean;
}

const HOUR_MS = 3_600_000;
/** How long samples are kept. */
const HISTORY_MS = 6 * HOUR_MS;
/** The trend is the change over this long. */
const TREND_MS = 3 * HOUR_MS;
/** One sampling step: a sample a little older than the trend window still counts as its start. */
export const SAMPLE_EVERY_MS = 15 * 60_000;
/** Less than this between the first and last sample is too little to call a trend. */
const MIN_SPAN_MS = HOUR_MS;
/** A change of less than this in 3 hours is steady. */
const STEADY_HPA = 1;
/** A fall of more than this in 3 hours is fast. */
const FAST_FALL_HPA = 3;

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** The whole degrees (0 to 359) and the compass point (N, NNE, ...) for a heading in degrees. */
export function headingText(heading: number): { degrees: number; point: string } {
  const degrees = ((Math.round(heading) % 360) + 360) % 360;
  return { degrees, point: POINTS[Math.round(degrees / 22.5) % 16] };
}

/** The samples from the last 6 hours, oldest first; anything not a finite pair of numbers is left out. */
export function trimHistory(samples: PressureSample[], now: number): PressureSample[] {
  return samples
    .filter(s => Number.isFinite(s.t) && Number.isFinite(s.hPa) && s.t <= now && s.t >= now - HISTORY_MS)
    .sort((a, b) => a.t - b.t);
}

/** The pressure trend over the last 3 hours, or null when the samples do not cover an hour yet. */
export function computeTrend(samples: PressureSample[], now: number): PressureTrend | null {
  const recent = trimHistory(samples, now).filter(s => s.t >= now - TREND_MS - SAMPLE_EVERY_MS);
  if (recent.length < 2) return null;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const span = last.t - first.t;
  if (span < MIN_SPAN_MS) return null;
  const changeHPa = ((last.hPa - first.hPa) * TREND_MS) / span;
  const direction: TrendDirection = Math.abs(changeHPa) < STEADY_HPA ? 'steady' : changeHPa > 0 ? 'rising' : 'falling';
  return { direction, changeHPa, fallingFast: changeHPa < -FAST_FALL_HPA };
}
