/**
 * The compass and barometer. The FieldkitSensors native module reads them on both platforms; a build without
 * the module reports neither sensor. Heading, pitch and roll are in degrees (heading from magnetic north, the
 * phone flat at pitch and roll 0), accuracy is 0 (unreliable) to 3 (high), pressure is in hPa.
 */
import { NativeEventEmitter, NativeModules } from 'react-native';

export interface Orientation { heading: number; pitch: number; roll: number; accuracy: number }
export interface SensorAvailability { compass: boolean; barometer: boolean }

interface FieldkitSensorsModule {
  getAvailability(): Promise<SensorAvailability>;
  startOrientation(): void;
  stopOrientation(): void;
  readPressure(): Promise<number>;
}

const ORIENTATION_EVENT = 'FieldkitSensors_orientation';

const nativeModule = () => NativeModules.FieldkitSensors as FieldkitSensorsModule | undefined;

export const sensors = {
  async getAvailability(): Promise<SensorAvailability> {
    return (await nativeModule()?.getAvailability()) ?? { compass: false, barometer: false };
  },

  /** Starts the compass; returns the call that stops it. */
  watchOrientation(onChange: (o: Orientation) => void): () => void {
    const native = nativeModule();
    if (!native) return () => {};
    const subscription = new NativeEventEmitter(NativeModules.FieldkitSensors).addListener(ORIENTATION_EVENT, onChange);
    native.startOrientation();
    return () => {
      native.stopOrientation();
      subscription.remove();
    };
  },

  /** One reading in hPa; rejects when the phone has no barometer or gives no reading. */
  readPressure(): Promise<number> {
    const native = nativeModule();
    return native ? native.readPressure() : Promise.reject(new Error('No barometer'));
  },
};
