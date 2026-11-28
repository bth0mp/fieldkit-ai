/**
 * Field mode: saves battery by loading local models with a shorter memory and refusing image generation.
 * The switch is the `fieldMode` app setting; this service owns what it means: the context cap, the image
 * refusal, and when to suggest it. Home only shows what it is told and forwards taps.
 *
 * The cap applies to local engines only (llama and LiteRT). A remote model keeps the context its server
 * reports. Saved settings never change.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAppStore } from '../stores/appStore';
import { createHydrationGatedStorage } from '../utils/hydrationGatedStorage';
import { showAlert, type AlertState } from '../utils/alertState';

export const FIELD_MODE_MAX_CONTEXT = 2048;
const FIELD_MODE_IMAGE_OFF = 'Image generation is off in Field mode.';

/** The battery level at or below which Field mode is suggested. */
const LOW_BATTERY = 0.2;

export interface PowerSnapshot {
  batteryLevel?: number | null;
  /** device-info's state: 'unplugged', 'charging', 'full' or 'unknown'. */
  batteryState?: string | null;
  lowPowerMode?: boolean | null;
}

const usableLevel = (level: number | null | undefined): level is number =>
  typeof level === 'number' && Number.isFinite(level) && level >= 0;

/** The battery as a whole percentage, or null when the phone does not report a level. */
export function batteryPercent(level: number | null | undefined): number | null {
  return usableLevel(level) ? Math.round(level * 100) : null;
}

/** Whether Home should offer Field mode. An unknown level never triggers it; the system battery saver can. */
export function shouldSuggestFieldMode(p: {
  batteryLevel: number | null | undefined;
  charging: boolean;
  lowPowerMode: boolean;
  fieldMode: boolean;
  dismissed: boolean;
}): boolean {
  if (p.fieldMode || p.dismissed || p.charging) return false;
  return (usableLevel(p.batteryLevel) && p.batteryLevel <= LOW_BATTERY) || p.lowPowerMode;
}

interface SuggestionState { dismissed: boolean }

const suggestionStorage = createHydrationGatedStorage<SuggestionState>();

/** Not now: held until the phone has been seen charging. Saved, so a restart does not bring it back. */
const useSuggestionStore = create<SuggestionState>()(persist(
  (): SuggestionState => ({ dismissed: false }),
  {
    name: '@fieldkit/field_mode_suggestion',
    storage: suggestionStorage.storage,
    onRehydrateStorage: suggestionStorage.onRehydrateStorage(),
    merge: suggestionStorage.merge<SuggestionState>((saved, current) => ({
      ...current,
      dismissed: typeof saved === 'object' && saved !== null && (saved as SuggestionState).dismissed === true,
    })),
  },
));
suggestionStorage.attach(useSuggestionStore);

const isCharging = (state: string | null | undefined) => state === 'charging' || state === 'full';

export const fieldModeService = {
  isOn(): boolean {
    return useAppStore.getState().settings.fieldMode === true;
  },

  set(on: boolean): void {
    useAppStore.getState().updateSettings({ fieldMode: on });
  },

  /** What the banner on Home shows for this power state, or null when it should not show. */
  suggestionFor(power: PowerSnapshot, dismissed: boolean): string | null {
    const show = shouldSuggestFieldMode({
      batteryLevel: power.batteryLevel,
      charging: isCharging(power.batteryState),
      lowPowerMode: power.lowPowerMode === true,
      fieldMode: this.isOn(),
      dismissed,
    });
    if (!show) return null;
    const percent = batteryPercent(power.batteryLevel);
    return percent !== null && percent <= LOW_BATTERY * 100
      ? `Battery at ${percent}%. Turn on Field mode?`
      : 'Battery saver is on. Turn on Field mode?';
  },

  /** Not now. */
  dismissSuggestion(): void {
    useSuggestionStore.setState({ dismissed: true });
  },

  /** Called with every power reading: a charging phone brings the suggestion back for the next low battery. */
  notePower(power: PowerSnapshot): void {
    if (isCharging(power.batteryState) && useSuggestionStore.getState().dismissed) {
      useSuggestionStore.setState({ dismissed: false });
    }
  },

  /** The alert every image request shows while Field mode is on, with the way out. */
  imageOffAlert(): AlertState {
    return showAlert('Field mode', FIELD_MODE_IMAGE_OFF, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Turn off Field mode', onPress: () => this.set(false) },
    ]);
  },
};

/** For the Home banner: whether Not now is in force. */
export const useFieldModeDismissed = (): boolean => useSuggestionStore(s => s.dismissed);

/** The context a local model loads with: the saved size, or at most 2048 while Field mode is on. */
export function fieldModeContextCap(saved: number): number {
  return fieldModeService.isOn() ? Math.min(saved, FIELD_MODE_MAX_CONTEXT) : saved;
}
