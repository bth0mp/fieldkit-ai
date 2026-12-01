/**
 * Fake: FieldkitSensors (NativeModules.FieldkitSensors, the compass and barometer). A data source and
 * recorder at the device boundary: getAvailability says which sensors the phone has, readPressure returns the
 * pressure the test set (rejecting NO_BAROMETER without the sensor, like the native module), and the compass
 * stream is driven by the test through setOrientation. It decides nothing about heading, trend or hints.
 *
 * Install after the boundary (installNativeBoundary / bootHome), before the screen is opened:
 *   const sensors = installSensorsFake(boundary, { barometer: true, pressure: 1009 });
 */
import type { NativeBoundary } from './nativeBoundary';

export interface SensorsFakeOptions {
  /** The phone has a compass (rotation vector sensor). Default true. */
  compass?: boolean;
  /** The phone has a barometer. Default true. */
  barometer?: boolean;
  /** What the barometer reads, in hPa. Default 1013. */
  pressure?: number;
}

export interface SensorsFake {
  module: Record<string, jest.Mock>;
  /** Send a compass reading to the app, as the native module's orientation event does. */
  setOrientation(o: { heading: number; pitch?: number; roll?: number; accuracy?: number }): void;
  /** Change what the next readPressure returns. */
  setPressure(hPa: number): void;
  /** Whether the app has the compass running (startOrientation called and not yet stopped). */
  orientationRunning(): boolean;
}

export const ORIENTATION_EVENT = 'FieldkitSensors_orientation';

export function installSensorsFake(boundary: NativeBoundary, opts: SensorsFakeOptions = {}): SensorsFake {
  const compass = opts.compass ?? true;
  const barometer = opts.barometer ?? true;
  let pressure = opts.pressure ?? 1013;
  let running = false;
  const module: Record<string, jest.Mock> = {
    getAvailability: jest.fn(async () => ({ compass, barometer })),
    startOrientation: jest.fn(() => { running = true; }),
    stopOrientation: jest.fn(() => { running = false; }),
    readPressure: jest.fn(async () => {
      if (!barometer) throw Object.assign(new Error('This phone has no barometer'), { code: 'NO_BAROMETER' });
      return pressure;
    }),
    // RN's NativeEventEmitter calls these on the module.
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  require('react-native').NativeModules.FieldkitSensors = module;
  return {
    module,
    setOrientation: ({ heading, pitch = 0, roll = 0, accuracy = 3 }) => {
      if (running) boundary.litertEvents.emit(ORIENTATION_EVENT, { heading, pitch, roll, accuracy });
    },
    setPressure: (hPa) => { pressure = hPa; },
    orientationRunning: () => running,
  };
}
