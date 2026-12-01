import { COLORS_LIGHT, COLORS_DARK, COLORS_NIGHT } from '../../../src/theme/palettes';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const BODY = ['text', 'textSecondary', 'textMuted', 'error', 'success', 'warning', 'info', 'primary', 'trending'] as const;
const BACKGROUNDS = ['background', 'surface', 'surfaceLight'] as const;

describe.each([
  ['light', COLORS_LIGHT],
  ['dark', COLORS_DARK],
  ['night', COLORS_NIGHT],
])('%s palette contrast', (_name, colors) => {
  it.each(BODY)('%s reaches 4.5:1 on every background', (token) => {
    for (const bg of BACKGROUNDS) {
      expect(ratio(colors[token], colors[bg])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('textDisabled reaches 3:1 on every background', () => {
    for (const bg of BACKGROUNDS) {
      expect(ratio(colors.textDisabled, colors[bg])).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('night palette', () => {
  it('has every token the other palettes have', () => {
    expect(Object.keys(COLORS_NIGHT).sort()).toEqual(Object.keys(COLORS_DARK).sort());
  });

  it('uses only red shades (green equals blue and stays low)', () => {
    for (const value of Object.values(COLORS_NIGHT)) {
      if (!value.startsWith('#')) continue;
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
      expect(r).toBeGreaterThanOrEqual(g);
      expect(g).toBe(b);
      expect(g).toBeLessThan(0x80);
    }
  });

  it('tells success from warning by brightness', () => {
    expect(luminance(COLORS_NIGHT.success)).toBeGreaterThan(luminance(COLORS_NIGHT.warning));
    expect(ratio(COLORS_NIGHT.success, COLORS_NIGHT.warning)).toBeGreaterThan(1.3);
  });
});
