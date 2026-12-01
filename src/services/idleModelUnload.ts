/**
 * Frees the models when the app has been in the background for a while. A loaded model holds RAM and keeps
 * the phone from resting; the next chat loads it again as usual. One fixed delay, no setting. A reply or
 * image that is still being made is never cut off: the check runs again after another delay.
 */
import { AppState } from 'react-native';
import { activeModelService } from './activeModelService';
import { generationService } from './generationService';
import { imageGenerationService } from './imageGenerationService';
import logger from '../utils/logger';

export const IDLE_UNLOAD_MS = 10 * 60 * 1000;

const busy = (): boolean =>
  generationService.getState().isGenerating || generationService.isTurnInFlight() || imageGenerationService.getState().isGenerating;

let stop: (() => void) | null = null;

/** Starts watching the app state. Safe to call twice; returns the way to stop. */
export function startIdleModelUnload(): () => void {
  if (stop) return stop;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const arm = () => {
    clear();
    timer = setTimeout(() => {
      timer = null;
      if (busy()) { arm(); return; }
      logger.log('[ModelIdle] Background for 10 minutes: unloading models');
      activeModelService.unloadAllModels(true).catch(() => { /* best effort; the next chat loads again */ });
    }, IDLE_UNLOAD_MS);
  };
  const sub = AppState.addEventListener('change', next => {
    if (next === 'active') clear();
    else if (!timer) arm();
  });
  stop = () => { sub.remove(); clear(); stop = null; };
  return stop;
}
