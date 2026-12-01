import { computeTrend, headingText, trimHistory } from '../../../../src/features/compass/pressureTrend';

const H = 3_600_000;
const NOW = 1_800_000_000_000;
const at = (hoursAgo: number, hPa: number) => ({ t: NOW - hoursAgo * H, hPa });

describe('headingText', () => {
  it('gives whole degrees and the nearest of 16 points', () => {
    expect(headingText(0)).toEqual({ degrees: 0, point: 'N' });
    expect(headingText(90)).toEqual({ degrees: 90, point: 'E' });
    expect(headingText(22.5)).toEqual({ degrees: 23, point: 'NNE' });
    expect(headingText(200)).toEqual({ degrees: 200, point: 'SSW' });
    expect(headingText(340)).toEqual({ degrees: 340, point: 'NNW' });
    expect(headingText(349)).toEqual({ degrees: 349, point: 'N' });
  });

  it('wraps a heading that rounds up to 360', () => {
    expect(headingText(359.6)).toEqual({ degrees: 0, point: 'N' });
    expect(headingText(-90)).toEqual({ degrees: 270, point: 'W' });
  });
});

describe('computeTrend', () => {
  it('is null with fewer than two samples or under an hour between them', () => {
    expect(computeTrend([], NOW)).toBeNull();
    expect(computeTrend([at(0, 1010)], NOW)).toBeNull();
    expect(computeTrend([at(0.5, 1010), at(0, 1005)], NOW)).toBeNull();
  });

  it('calls a fall of more than 3 hPa in 3 hours falling fast', () => {
    const trend = computeTrend([at(3, 1013), at(1.5, 1011), at(0, 1009)], NOW)!;
    expect(trend.direction).toBe('falling');
    expect(trend.changeHPa).toBeCloseTo(-4, 5);
    expect(trend.fallingFast).toBe(true);
  });

  it('does not call exactly 3 hPa in 3 hours fast', () => {
    const trend = computeTrend([at(3, 1013), at(0, 1010)], NOW)!;
    expect(trend.direction).toBe('falling');
    expect(trend.fallingFast).toBe(false);
  });

  it('calls a change under 1 hPa in 3 hours steady, either way', () => {
    expect(computeTrend([at(3, 1013), at(0, 1012.5)], NOW)!.direction).toBe('steady');
    expect(computeTrend([at(3, 1013), at(0, 1013.9)], NOW)!.direction).toBe('steady');
  });

  it('calls a rise rising and never fast', () => {
    const trend = computeTrend([at(3, 1005), at(0, 1011)], NOW)!;
    expect(trend.direction).toBe('rising');
    expect(trend.changeHPa).toBeCloseTo(6, 5);
    expect(trend.fallingFast).toBe(false);
  });

  it('scales samples that cover less than 3 hours up to 3 hours', () => {
    const trend = computeTrend([at(1.5, 1013), at(0, 1011.5)], NOW)!;
    expect(trend.changeHPa).toBeCloseTo(-3, 5);
    expect(computeTrend([at(1, 1013), at(0, 1011.5)], NOW)!.fallingFast).toBe(true);
  });

  it('measures from the first sample inside the 3 hour window, not older ones', () => {
    const trend = computeTrend([at(5, 1030), at(3, 1013), at(0, 1013)], NOW)!;
    expect(trend.direction).toBe('steady');
  });

  it('counts a sample a step older than 3 hours as the start of the window', () => {
    const trend = computeTrend([{ t: NOW - 3 * H - 60_000, hPa: 1013 }, at(0, 1009)], NOW)!;
    expect(trend.fallingFast).toBe(true);
  });
});

describe('trimHistory', () => {
  it('keeps the last 6 hours, oldest first, and drops bad entries', () => {
    const kept = trimHistory([at(0, 1000), at(7, 990), at(2, 1005), { t: NaN, hPa: 1 }, { t: NOW - H, hPa: Infinity }, { t: NOW + H, hPa: 1000 }], NOW);
    expect(kept.map(s => s.hPa)).toEqual([1005, 1000]);
  });
});
