/**
 * Keeps the screen on while a screen of the app needs it (the First aid timers). The FieldkitScreen native
 * module does it on both platforms; a build without the module leaves the screen to time out as usual.
 */
import { NativeModules } from 'react-native';

interface FieldkitScreenModule {
  setKeepScreenOn(on: boolean): void;
}

export function setKeepScreenOn(on: boolean): void {
  const native = NativeModules.FieldkitScreen as FieldkitScreenModule | undefined;
  native?.setKeepScreenOn(on);
}
