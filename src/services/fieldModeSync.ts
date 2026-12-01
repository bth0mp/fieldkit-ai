/**
 * Field mode and a model that is already loaded. The context cap applies when a model loads, so turning
 * Field mode on or off (by hand or from the low-battery offer) would change nothing until the next load. This
 * reloads the loaded local text model with the cap (on) or at its saved context (off), but only when the cap
 * would change something, and never while a reply is being made: it waits for the reply to end.
 */
import { useAppStore } from '../stores/appStore';
import { APP_CONFIG } from '../constants';
import { activeModelService } from './activeModelService';
import { generationService } from './generationService';
import { imageGenerationService } from './imageGenerationService';
import { FIELD_MODE_MAX_CONTEXT } from './fieldMode';
import logger from '../utils/logger';

const RETRY_MS = 2000;

const busy = (): boolean =>
  generationService.getState().isGenerating || generationService.isTurnInFlight() || imageGenerationService.getState().isGenerating;

/** Whether the loaded local text model holds more context than Field mode allows. */
function loadedModelExceedsCap(): string | null {
  const { text } = activeModelService.getActiveModels();
  const { textModelId } = activeModelService.getLoadedModelIds();
  if (!text.isLoaded || !textModelId) return null;
  const { downloadedModels, settings } = useAppStore.getState();
  const model = downloadedModels.find(m => m.id === textModelId);
  if (!model) return null; // a remote model keeps the context its server reports
  const saved = model.engine === 'litert' ? settings.liteRTMaxTokens ?? 4096 : settings.contextLength || APP_CONFIG.maxContextLength;
  return saved > FIELD_MODE_MAX_CONTEXT ? textModelId : null;
}

let retryTimer: ReturnType<typeof setTimeout> | null = null;

async function applyToLoadedModel(on: boolean): Promise<void> {
  retryTimer = null;
  if ((useAppStore.getState().settings.fieldMode === true) !== on) return;
  const id = loadedModelExceedsCap();
  if (!id) return;
  if (busy()) {
    retryTimer = setTimeout(() => { applyToLoadedModel(on).catch(() => {}); }, RETRY_MS);
    return;
  }
  try {
    await activeModelService.unloadTextModel(true);
    await activeModelService.loadTextModel(id);
  } catch (e) {
    logger.warn('[FieldMode] Could not reload the model with Field mode settings:', e);
  }
}

let stop: (() => void) | null = null;

/** Starts watching the Field mode setting. Safe to call twice; returns the way to stop. */
export function startFieldModeSync(): () => void {
  if (stop) return stop;
  let last = useAppStore.getState().settings.fieldMode === true;
  const unsub = useAppStore.subscribe(state => {
    const on = state.settings.fieldMode === true;
    if (on === last) return;
    last = on;
    // A reload still waiting for a reply to end never happened, so turning off has nothing to undo.
    const unapplied = retryTimer !== null;
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (on || !unapplied) applyToLoadedModel(on).catch(() => {});
  });
  stop = () => {
    unsub();
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    stop = null;
  };
  return stop;
}
