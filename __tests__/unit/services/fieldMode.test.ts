import {
  FIELD_MODE_MAX_CONTEXT,
  batteryPercent,
  fieldModeContextCap,
  shouldSuggestFieldMode,
} from '../../../src/services/fieldMode';
import { useAppStore } from '../../../src/stores/appStore';

const base = { batteryLevel: 0.18, charging: false, lowPowerMode: false, fieldMode: false, dismissed: false };

describe('shouldSuggestFieldMode', () => {
  it('suggests at 18% unplugged with Field mode off and not dismissed', () => {
    expect(shouldSuggestFieldMode(base)).toBe(true);
  });
  it('suggests exactly at 20% and not at 21%', () => {
    expect(shouldSuggestFieldMode({ ...base, batteryLevel: 0.2 })).toBe(true);
    expect(shouldSuggestFieldMode({ ...base, batteryLevel: 0.21 })).toBe(false);
  });
  it('stays quiet when charging, when Field mode is on, or when dismissed', () => {
    expect(shouldSuggestFieldMode({ ...base, charging: true })).toBe(false);
    expect(shouldSuggestFieldMode({ ...base, fieldMode: true })).toBe(false);
    expect(shouldSuggestFieldMode({ ...base, dismissed: true })).toBe(false);
  });
  it('suggests when the battery saver is on at 50%', () => {
    expect(shouldSuggestFieldMode({ ...base, batteryLevel: 0.5, lowPowerMode: true })).toBe(true);
  });
  it('an unknown level never triggers on its own', () => {
    for (const batteryLevel of [-1, null, undefined]) {
      expect(shouldSuggestFieldMode({ ...base, batteryLevel })).toBe(false);
    }
  });
});

describe('batteryPercent', () => {
  it('rounds a level to a percentage and reports an unknown level as null', () => {
    expect(batteryPercent(0.18)).toBe(18);
    expect(batteryPercent(-1)).toBeNull();
    expect(batteryPercent(null)).toBeNull();
    expect(batteryPercent(undefined)).toBeNull();
  });
});

describe('fieldModeContextCap', () => {
  afterEach(() => useAppStore.getState().updateSettings({ fieldMode: false }));
  it('caps a saved context only while Field mode is on', () => {
    expect(FIELD_MODE_MAX_CONTEXT).toBe(2048);
    expect(fieldModeContextCap(4096)).toBe(4096);
    useAppStore.getState().updateSettings({ fieldMode: true });
    expect(fieldModeContextCap(4096)).toBe(2048);
    expect(fieldModeContextCap(1024)).toBe(1024);
  });
});
