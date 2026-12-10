/**
 * First aid (rendered): the Kit tab opens a First aid screen with a CPR beat and tourniquet clocks. The beat
 * counts 1 to 30 at 110 a minute, clicks and buzzes each beat, then shows "2 breaths" for 4 seconds before the
 * next cycle. "Tourniquet on" starts a clock with the time it went on (24-hour) and the time since; removing one
 * asks first. The screen stays on only while the beat or a clock is running, and leaving it stops the beat.
 *
 * Real AppNavigator in a real NavigationContainer (the global stub of useNavigation is lifted), the real Kit and
 * First aid screens, the beat service and the clock store. Device leaves only: installNativeBoundary (the
 * FieldkitScreen native module, the audio the click goes through), the phone's vibrator, AsyncStorage, and the
 * clock, which is faked and fixed.
 */
import { Vibration } from 'react-native';
import { bootHome } from '../../harness/modelsApp';

jest.mock('@react-navigation/native', () => jest.requireActual('@react-navigation/native'));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const BEAT_MS = 60000 / 110;

/** Boots the app, then opens First aid through the Kit tab, with the clock fixed at 14:05 on the day. */
async function openFirstAid() {
  const app = await bootHome({ totalGB: 12 });
  const { rtl, ui } = app;
  jest.useFakeTimers({ now: new Date(2026, 10, 27, 14, 5, 0) });
  rtl.fireEvent.press(ui.getByTestId('kit-tab'));
  await rtl.waitFor(() => expect(ui.getByTestId('kit-first-aid')).toBeTruthy());
  rtl.fireEvent.press(ui.getByTestId('kit-first-aid'));
  await rtl.waitFor(() => expect(ui.getByText('CPR beat')).toBeTruthy());
  const advance = (ms: number) => rtl.act(async () => { jest.advanceTimersByTime(ms); });
  const beats = async (n: number) => { for (let i = 0; i < n; i++) await advance(BEAT_MS); };
  return { ...app, advance, beats };
}

describe('First aid (rendered)', () => {
  beforeEach(() => { (Vibration.vibrate as jest.Mock).mockClear(); });
  afterEach(() => { jest.useRealTimers(); });

  it('lets the screen sleep and runs no timer while nothing is running, and keeps it on once a clock or the beat is', async () => {
    const { rtl, ui, boundary } = await openFirstAid();
    const awake = () => boundary.screen.setKeepScreenOn.mock.calls.filter(c => c[0] === true).length;
    expect(awake()).toBe(0);
    const clockTick = jest.spyOn(global, 'setInterval');
    const ticks = () => clockTick.mock.calls.filter(c => c[1] === 15000).length;
    expect(ticks()).toBe(0);

    rtl.fireEvent.press(ui.getByText('Tourniquet on'));
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(true);
    expect(ticks()).toBe(1);

    rtl.fireEvent.press(ui.getByLabelText('Remove tourniquet 1'));
    rtl.fireEvent.press(ui.getByText('Remove'));
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(false);
    clockTick.mockRestore();

    rtl.fireEvent.press(ui.getByText('Start'));
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(true);
    rtl.fireEvent.press(ui.getByText('Stop'));
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(false);
  }, 40000);

  it('prints what the guide says, lets the screen sleep on leaving, and stops the beat', async () => {
    const { rtl, ui, boundary } = await openFirstAid();
    rtl.fireEvent.press(ui.getByText('Start'));
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(true);

    for (const line of [
      'Push at 100 to 120 a minute. Alone: 30 pushes, then 2 breaths.',
      'Source: ATP 4-02.11 (March 2026), para 6-45',
      "The beat stops while you're in another app.",
      'Mark each tourniquet site with the time it went on.',
      'Source: ATP 4-02.11, para 7-14',
      'A timing aid. It does not replace first aid training.',
    ]) {
      expect(ui.getByText(line)).toBeTruthy();
    }

    rtl.fireEvent.press(ui.getByLabelText('Back'));
    await rtl.waitFor(() => expect(ui.queryByText('CPR beat')).not.toBeOnTheScreen());
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(false);
  }, 40000);

  it('counts 30 compressions at 110 a minute, shows 2 breaths for 4 seconds, then starts again', async () => {
    const { rtl, ui, boundary, advance, beats } = await openFirstAid();
    expect(ui.getByTestId('first-aid-count')).toHaveTextContent('0');

    rtl.fireEvent.press(ui.getByText('Start'));
    expect(ui.getByTestId('first-aid-count')).toHaveTextContent('1');
    expect(boundary.audioClicks()).toBe(1);
    expect(Vibration.vibrate).toHaveBeenCalledTimes(1);
    expect(Vibration.vibrate).toHaveBeenLastCalledWith(30);

    await beats(29);
    expect(ui.getByTestId('first-aid-count')).toHaveTextContent('30');
    expect(ui.queryByText('2 breaths')).toBeNull();
    expect(boundary.audioClicks()).toBe(30);

    await beats(1);
    expect(ui.getByText('2 breaths')).toBeTruthy();
    // The pause is silent.
    await advance(3900);
    expect(ui.getByText('2 breaths')).toBeTruthy();
    expect(boundary.audioClicks()).toBe(30);

    await advance(100);
    expect(ui.getByTestId('first-aid-count')).toHaveTextContent('1');
    expect(boundary.audioClicks()).toBe(31);
  }, 40000);

  it('stops on Stop, and stops buzzing when Vibrate is switched off', async () => {
    const { rtl, ui, boundary, beats } = await openFirstAid();
    rtl.fireEvent.press(ui.getByText('Start'));
    await beats(2);
    expect(Vibration.vibrate).toHaveBeenCalledTimes(3);

    rtl.fireEvent(ui.getByLabelText('Vibrate with each beat'), 'valueChange', false);
    await beats(2);
    expect(Vibration.vibrate).toHaveBeenCalledTimes(3);
    expect(boundary.audioClicks()).toBe(5);

    expect(boundary.audioStreamRunning()).toBe(true);
    rtl.fireEvent.press(ui.getByText('Stop'));
    expect(ui.getByText('Start')).toBeTruthy();
    await beats(5);
    expect(boundary.audioClicks()).toBe(5);
    // Stop closes the output stream, so nothing keeps drawing power after the beat.
    expect(boundary.audioStreamRunning()).toBe(false);

    // Start again: the clicks come back.
    rtl.fireEvent.press(ui.getByText('Start'));
    await beats(1);
    expect(boundary.audioClicks()).toBe(7);
    expect(boundary.audioStreamRunning()).toBe(true);
  }, 40000);

  it('stops the beat when the person leaves the screen', async () => {
    const { rtl, ui, boundary, beats } = await openFirstAid();
    rtl.fireEvent.press(ui.getByText('Start'));
    await beats(3);
    expect(boundary.audioClicks()).toBe(4);

    rtl.fireEvent.press(ui.getByLabelText('Back'));
    await rtl.waitFor(() => expect(ui.queryByText('CPR beat')).not.toBeOnTheScreen());
    await beats(5);
    expect(boundary.audioClicks()).toBe(4);
  }, 40000);

  it('starts a clock with the time it went on and the time since, and removes it after asking', async () => {
    const { rtl, ui, advance } = await openFirstAid();

    rtl.fireEvent.press(ui.getByText('Tourniquet on'));
    expect(ui.getByText('Tourniquet 1')).toBeTruthy();
    expect(ui.getByText('On at 14:05')).toBeTruthy();
    expect(ui.getByText('Under 1 min ago')).toBeTruthy();

    // The time since is worked out again while the screen is open.
    await advance(12 * 60_000);
    expect(ui.getByText('12 min ago')).toBeTruthy();
    await advance(63 * 60_000);
    expect(ui.getByText('1 h 15 min ago')).toBeTruthy();

    rtl.fireEvent.press(ui.getByText('Tourniquet on'));
    expect(ui.getByText('Tourniquet 2')).toBeTruthy();
    expect(ui.getByText('On at 15:20')).toBeTruthy();

    // Cancel leaves it; Remove takes only that clock away.
    rtl.fireEvent.press(ui.getByLabelText('Remove tourniquet 1'));
    expect(ui.getByText('Remove tourniquet 1?')).toBeTruthy();
    expect(ui.getByText('This only removes the clock.')).toBeTruthy();
    rtl.fireEvent.press(ui.getByText('Cancel'));
    expect(ui.getByText('Tourniquet 1')).toBeTruthy();

    rtl.fireEvent.press(ui.getByLabelText('Remove tourniquet 1'));
    rtl.fireEvent.press(ui.getByText('Remove'));
    expect(ui.queryByText('Tourniquet 1')).toBeNull();
    expect(ui.getByText('Tourniquet 2')).toBeTruthy();

    // The next one is numbered above the highest still there.
    rtl.fireEvent.press(ui.getByText('Tourniquet on'));
    expect(ui.getByText('Tourniquet 3')).toBeTruthy();
  }, 40000);
});
