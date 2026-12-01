/** Starts the services that save battery: Field mode reloading the loaded model, and unloading models left idle in the background. */
import { startFieldModeSync } from './fieldModeSync';
import { startIdleModelUnload } from './idleModelUnload';

export function startPowerSaving(): void {
  startFieldModeSync();
  startIdleModelUnload();
}
