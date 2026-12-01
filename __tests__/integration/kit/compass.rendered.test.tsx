/**
 * Compass (rendered): the Kit tab opens a Compass screen that works with no model and no network. It shows the
 * heading in degrees and as a compass point, labelled magnetic; a calibration hint when the sensor reports low
 * accuracy; a level; and, on a phone with a barometer, the air pressure with its 3 hour trend. Pressure falling
 * by more than 3 hPa in 3 hours shows a warning. A phone without a barometer shows no pressure section.
 *
 * Real AppNavigator in a real NavigationContainer, the real Kit and Compass screens, the compass service and
 * its pressure history. Device leaves only: installNativeBoundary, the FieldkitSensors fake (the compass stream
 * and the barometer) and AsyncStorage, where the earlier pressure samples are seeded.
 */
import { bootHome } from '../../harness/modelsApp';
import { installSensorsFake, type SensorsFakeOptions } from '../../harness/sensorsFake';

jest.mock('@react-navigation/native', () => jest.requireActual('@react-navigation/native'));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const HOUR_MS = 3_600_000;

/** Boots the app and opens Compass through the Kit tab; `earlier` are pressure samples taken hoursAgo, saved by earlier visits. */
async function openCompass(sensorOpts: SensorsFakeOptions, earlier: { hoursAgo: number; hPa: number }[] = []) {
  const app = await bootHome({ totalGB: 12 });
  const { rtl, ui, boundary } = app;
  const sensors = installSensorsFake(boundary, sensorOpts);
  const AsyncStorage = require('@react-native-async-storage/async-storage').default
    ?? require('@react-native-async-storage/async-storage');
  await AsyncStorage.setItem('@fieldkit/pressure-history', JSON.stringify(earlier.map(e => ({ t: Date.now() - e.hoursAgo * HOUR_MS, hPa: e.hPa }))));
  rtl.fireEvent.press(ui.getByTestId('kit-tab'));
  await rtl.waitFor(() => expect(ui.getByTestId('kit-compass')).toBeTruthy());
  rtl.fireEvent.press(ui.getByTestId('kit-compass'));
  return { ...app, sensors };
}

describe('Compass (rendered)', () => {
  it('shows the heading in degrees and as a point, labelled magnetic, with a level', async () => {
    const { rtl, ui, sensors } = await openCompass({ barometer: false });
    await rtl.waitFor(() => expect(sensors.orientationRunning()).toBe(true));

    rtl.act(() => sensors.setOrientation({ heading: 90, pitch: 0.4, roll: -0.3 }));
    expect(ui.getByText('90°')).toBeTruthy();
    expect(ui.getByText('E')).toBeTruthy();
    expect(ui.getByText('magnetic')).toBeTruthy();
    expect(ui.getByText('Level')).toBeTruthy();
    expect(ui.getByText('Flat')).toBeTruthy();
    expect(ui.queryByText('Move the phone in a figure 8 to calibrate')).toBeNull();

    rtl.act(() => sensors.setOrientation({ heading: 202, pitch: 6, roll: -3, accuracy: 3 }));
    expect(ui.getByText('202°')).toBeTruthy();
    expect(ui.getByText('SSW')).toBeTruthy();
    expect(ui.getByText('Front to back 6°, side to side -3°')).toBeTruthy();
  });

  it('asks for a figure 8 only while the sensor reports low accuracy', async () => {
    const { rtl, ui, sensors } = await openCompass({ barometer: false });
    await rtl.waitFor(() => expect(sensors.orientationRunning()).toBe(true));

    rtl.act(() => sensors.setOrientation({ heading: 10, accuracy: 1 }));
    expect(ui.getByText('Move the phone in a figure 8 to calibrate')).toBeTruthy();
    rtl.act(() => sensors.setOrientation({ heading: 10, accuracy: 3 }));
    expect(ui.queryByText('Move the phone in a figure 8 to calibrate')).toBeNull();
  });

  it('stops the compass when the screen is left', async () => {
    const { rtl, ui, sensors } = await openCompass({ barometer: false });
    await rtl.waitFor(() => expect(sensors.orientationRunning()).toBe(true));
    rtl.fireEvent.press(ui.getByLabelText('Back'));
    await rtl.waitFor(() => expect(sensors.orientationRunning()).toBe(false));
  });

  it('shows the pressure and a falling-fast warning when it fell more than 3 hPa in 3 hours', async () => {
    const { rtl, ui } = await openCompass({ pressure: 1009 }, [{ hoursAgo: 3, hPa: 1013 }, { hoursAgo: 1.5, hPa: 1011 }]);
    await rtl.waitFor(() => expect(ui.getByText('1009.0 hPa')).toBeTruthy());
    expect(ui.getByText('Falling, -4.0 hPa in 3 h')).toBeTruthy();
    expect(ui.getByText('Pressure falling fast: weather may turn')).toBeTruthy();
  });

  it('shows a steady trend without the warning', async () => {
    const { rtl, ui } = await openCompass({ pressure: 1012.6 }, [{ hoursAgo: 3, hPa: 1013 }, { hoursAgo: 1.5, hPa: 1012.9 }]);
    await rtl.waitFor(() => expect(ui.getByText('1012.6 hPa')).toBeTruthy());
    expect(ui.getByText('Steady, -0.4 hPa in 3 h')).toBeTruthy();
    expect(ui.queryByText('Pressure falling fast: weather may turn')).toBeNull();
  });

  it('says the trend needs time when there are no earlier samples', async () => {
    const { rtl, ui } = await openCompass({ pressure: 1009 });
    await rtl.waitFor(() => expect(ui.getByText('1009.0 hPa')).toBeTruthy());
    expect(ui.getByText('The 3 hour trend shows after about an hour on this screen.')).toBeTruthy();
  });

  it('hides the pressure section on a phone without a barometer', async () => {
    const { rtl, ui, sensors } = await openCompass({ barometer: false });
    await rtl.waitFor(() => expect(sensors.orientationRunning()).toBe(true));
    expect(ui.queryByText('Air pressure')).toBeNull();
    expect(ui.getByText('This phone has no barometer, so there is no air pressure reading.')).toBeTruthy();
    expect(ui.queryByTestId('compass-pressure')).toBeNull();
    expect(sensors.module.readPressure).not.toHaveBeenCalled();
  });

  it('says so plainly when the phone has no compass sensor', async () => {
    const { rtl, ui, sensors } = await openCompass({ compass: false, barometer: false });
    await rtl.waitFor(() => expect(ui.getByText('This phone has no compass sensor.')).toBeTruthy());
    expect(sensors.module.startOrientation).not.toHaveBeenCalled();
    expect(ui.queryByText('Level')).toBeNull();
  });
});
