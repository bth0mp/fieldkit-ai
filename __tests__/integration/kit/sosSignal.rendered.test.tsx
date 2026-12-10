/**
 * SOS signal (rendered): the Kit tab opens an SOS signal screen whose light flashes ... --- ... in International
 * Morse timing (a dash is three dots, one dot of silence between marks, seven after each run), over and over.
 * A tone sounds with each mark unless Sound is off, and the phone buzzes with each mark when Vibrate is on. The
 * screen stays on while it sends; Stop or leaving the screen ends it and closes the audio stream. The Distress
 * signals card in Quick reference offers it too.
 *
 * Real AppNavigator in a real NavigationContainer, the real Kit and SOS signal screens and the signal service.
 * Device leaves only: installNativeBoundary (the FieldkitScreen native module, the audio the tone goes through),
 * the phone's vibrator, and the clock, which is faked.
 */
import { StyleSheet, Vibration } from 'react-native';
import { bootHome } from '../../harness/modelsApp';

jest.mock('@react-navigation/native', () => jest.requireActual('@react-navigation/native'));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const DOT_MS = 240;
/** One run of SOS, a dot at a time: X lit, . dark. Three short, three long, three short, then seven dark. */
const ONE_RUN = 'X.X.X.XXX.XXX.XXX.X.X.X.......';

async function openSignal() {
  const app = await bootHome({ totalGB: 12 });
  const { rtl, ui } = app;
  jest.useFakeTimers();
  rtl.fireEvent.press(ui.getByTestId('kit-tab'));
  await rtl.waitFor(() => expect(ui.getByTestId('kit-signal')).toBeTruthy());
  rtl.fireEvent.press(ui.getByTestId('kit-signal'));
  await rtl.waitFor(() => expect(ui.getByText('Send SOS')).toBeTruthy());
  const advance = (ms: number) => rtl.act(async () => { jest.advanceTimersByTime(ms); });
  const lit = () => StyleSheet.flatten(ui.getByTestId('signal-light').props.style).backgroundColor === '#FFFFFF';
  /** The light over the next `dots` dots, read once a dot. Start it half a dot in, so no read falls on a change. */
  const watch = async (dots: number) => {
    let seen = '';
    for (let i = 0; i < dots; i++) {
      seen += lit() ? 'X' : '.';
      await advance(DOT_MS);
    }
    return seen;
  };
  return { ...app, advance, lit, watch };
}

describe('SOS signal (rendered)', () => {
  beforeEach(() => { (Vibration.vibrate as jest.Mock).mockClear(); });
  afterEach(() => { jest.useRealTimers(); });

  it('flashes SOS in Morse timing, run after run, with a tone for each mark, and keeps the screen on', async () => {
    const { rtl, ui, boundary, advance, lit, watch } = await openSignal();
    expect(lit()).toBe(false);
    expect(ui.getByText(/Turn the screen brightness all the way up/)).toBeTruthy();
    expect(ui.getByText('SOS in International Morse code, ITU-R M.1677-1')).toBeTruthy();
    expect(boundary.screen.setKeepScreenOn).not.toHaveBeenCalledWith(true);

    rtl.fireEvent.press(ui.getByText('Send SOS'));
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(true);
    expect(ui.queryByText(/Turn the screen brightness all the way up/)).toBeNull();
    expect(ui.getByLabelText('Signal light, sending SOS')).toBeTruthy();
    // While it sends, the notes make way for the light; Stop and the switches stay.
    expect(ui.queryByText("The signal stops while you're in another app.")).not.toBeOnTheScreen();
    expect(ui.getByText('Stop')).toBeTruthy();
    expect(ui.getByLabelText('Sound the signal')).toBeTruthy();
    await advance(DOT_MS / 2);

    expect(await watch(ONE_RUN.length)).toBe(ONE_RUN);
    // A tone for each of the 9 marks, and the next run's first mark has just begun.
    expect(boundary.audioClicks()).toBe(10);
    // The next run follows on its own.
    expect(await watch(ONE_RUN.length)).toBe(ONE_RUN);
    expect(boundary.audioClicks()).toBe(19);
    // Vibrate starts off.
    expect(Vibration.vibrate).not.toHaveBeenCalled();
  }, 40000);

  it('buzzes each mark for as long as it lasts when Vibrate is on, and goes quiet when Sound is off', async () => {
    const { rtl, ui, boundary, advance } = await openSignal();
    rtl.fireEvent(ui.getByLabelText('Vibrate with the signal'), 'valueChange', true);
    rtl.fireEvent(ui.getByLabelText('Sound the signal'), 'valueChange', false);
    rtl.fireEvent.press(ui.getByText('Send SOS'));
    // Up to half a dot before the next run starts.
    await advance((ONE_RUN.length - 0.5) * DOT_MS);

    expect((Vibration.vibrate as jest.Mock).mock.calls.map(c => c[0])).toEqual(
      [1, 1, 1, 3, 3, 3, 1, 1, 1].map(dots => dots * DOT_MS),
    );
    expect(boundary.audioClicks()).toBe(0);

    rtl.fireEvent(ui.getByLabelText('Sound the signal'), 'valueChange', true);
    await advance(ONE_RUN.length * DOT_MS);
    expect(boundary.audioClicks()).toBe(9);
  }, 40000);

  it('stops on Stop: the light goes dark, the tones end and the screen may sleep', async () => {
    const { rtl, ui, boundary, advance, lit } = await openSignal();
    rtl.fireEvent.press(ui.getByText('Send SOS'));
    await advance(4 * DOT_MS);
    expect(boundary.audioStreamRunning()).toBe(true);

    rtl.fireEvent.press(ui.getByText('Stop'));
    expect(lit()).toBe(false);
    expect(ui.getByText('Send SOS')).toBeTruthy();
    expect(ui.getByText("The signal stops while you're in another app.")).toBeTruthy();
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(false);
    expect(boundary.audioStreamRunning()).toBe(false);
    const tones = boundary.audioClicks();
    await advance(ONE_RUN.length * DOT_MS);
    expect(boundary.audioClicks()).toBe(tones);
    expect(lit()).toBe(false);
  }, 40000);

  it('sends a typed message in Morse with letter and word gaps, and shows what goes out first', async () => {
    const { rtl, ui, boundary, advance, watch } = await openSignal();
    rtl.fireEvent.changeText(ui.getByTestId('signal-message'), 'ok!');
    expect(ui.getByTestId('signal-sending')).toHaveTextContent('OK  --- -.-');
    expect(ui.getByText('Morse has no code for !, so it is left out.')).toBeTruthy();

    rtl.fireEvent.press(ui.getByText('Send message'));
    expect(ui.getByLabelText('Signal light, sending OK')).toBeTruthy();
    await advance(DOT_MS / 2);
    // O, three dots dark between letters, K, then seven dark.
    expect(await watch(30)).toBe('XXX.XXX.XXX...XXX.X.XXX.......');
    expect(boundary.audioClicks()).toBe(6 + 1);

    // A new message waits for the run to end: no run is sent half one, half the other.
    rtl.fireEvent.changeText(ui.getByTestId('signal-message'), 'e e');
    expect(await watch(30)).toBe('XXX.XXX.XXX...XXX.X.XXX.......');
    expect(await watch(16)).toBe('X.......X.......');
  }, 40000);

  it('sends typed SOS as the distress signal, one run with no letter gaps', async () => {
    const { rtl, ui, advance, watch } = await openSignal();
    rtl.fireEvent.changeText(ui.getByTestId('signal-message'), 'sos');
    expect(ui.getByText('Send SOS')).toBeTruthy();
    rtl.fireEvent.press(ui.getByText('Send SOS'));
    await advance(DOT_MS / 2);
    expect(await watch(ONE_RUN.length)).toBe(ONE_RUN);
  }, 40000);

  it("is offered under the Distress signals card that Home's Signals button opens", async () => {
    const { rtl, ui } = await bootHome({ totalGB: 12 });
    rtl.fireEvent.press(ui.getByTestId('emergency-signals'));
    const offer = await rtl.waitFor(() => ui.getByText('Send SOS with this phone'));
    // Only the distress card offers it.
    expect(ui.getAllByText(/with this phone/)).toHaveLength(1);

    rtl.fireEvent.press(offer);
    await rtl.waitFor(() => expect(ui.getByText('Send SOS')).toBeTruthy());
    expect(ui.getByLabelText('Signal light, off')).toBeTruthy();
  }, 40000);

  it('stops when the person leaves the screen', async () => {
    const { rtl, ui, boundary, advance } = await openSignal();
    rtl.fireEvent.press(ui.getByText('Send SOS'));
    await advance(2 * DOT_MS);
    const tones = boundary.audioClicks();

    rtl.fireEvent.press(ui.getByLabelText('Back'));
    await rtl.waitFor(() => expect(ui.queryByText('Send SOS')).not.toBeOnTheScreen());
    expect(boundary.screen.setKeepScreenOn).toHaveBeenLastCalledWith(false);
    await advance(ONE_RUN.length * DOT_MS);
    expect(boundary.audioClicks()).toBe(tones);
    expect(boundary.audioStreamRunning()).toBe(false);
  }, 40000);
});
