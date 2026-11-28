/**
 * Field mode (rendered): a Settings row saves battery by loading models with a shorter memory and turning
 * image generation off; Home shows a chip while it is on and offers it when the battery is low.
 *
 * Real stack: SettingsScreen, HomeScreen, the chat's image path, the model load into the llama fake, and the
 * Field mode service with its stores. Device leaves only: the harness's native fakes, navigation, and the
 * power state react-native-device-info reports.
 */
import { setupChatScreen } from '../../harness/chatHarness';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const power = (over: Record<string, unknown>) => {
  (globalThis as { __powerState?: object }).__powerState = { batteryLevel: 0.9, batteryState: 'unplugged', lowPowerMode: false, ...over };
};

async function setup() {
  const t = await setupChatScreen({ engine: 'llama', deferInitialLoad: true });
  const { SettingsScreen } = require('../../../src/screens/SettingsScreen');
  const { HomeScreen } = require('../../../src/screens/HomeScreen');
  const nav = { navigate: mockNavigate, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} };
  return { ...t, SettingsScreen, HomeScreen, nav };
}

describe('Field mode (rendered)', () => {
  beforeEach(() => { mockNavigate.mockClear(); });

  it('loads a model with context 2048 while the saved 4096 stays saved', async () => {
    power({});
    const t = await setup();
    const { rtl, React, boundary } = t;
    t.useAppStore.getState().updateSettings({ contextLength: 4096 });
    const settings = rtl.render(React.createElement(t.SettingsScreen));
    expect(settings.getByText('Field mode')).toBeTruthy();
    expect(settings.getByText('Saves battery. Shorter memory, no image generation. Applies the next time a model loads.')).toBeTruthy();
    rtl.fireEvent.press(settings.getByTestId('field-mode-on'));
    settings.unmount();

    await require('../../../src/services/activeModelService').activeModelService.loadTextModel('m');
    const calls = boundary.llama!.module.initLlama.mock.calls;
    expect((calls[calls.length - 1][0] as { n_ctx: number }).n_ctx).toBe(2048);
    expect(t.useAppStore.getState().settings.contextLength).toBe(4096);
    expect(require('../../../src/services/llm').llmService.getPerformanceSettings().contextLength).toBe(2048);
  }, 30000);

  it('caps a LiteRT model at 2048 tokens while the saved 4096 stays saved', async () => {
    const t = await setupChatScreen({ engine: 'litert', deferInitialLoad: true });
    power({});
    const { rtl, React, boundary } = t;
    const { SettingsScreen } = require('../../../src/screens/SettingsScreen');
    const settings = rtl.render(React.createElement(SettingsScreen));
    rtl.fireEvent.press(settings.getByTestId('field-mode-on'));
    settings.unmount();
    await require('../../../src/services/activeModelService').activeModelService.loadTextModel('m');
    const calls = boundary.litert.module.loadModel.mock.calls;
    expect(calls[calls.length - 1][4]).toBe(2048);
    expect(t.useAppStore.getState().settings.liteRTMaxTokens).toBe(4096);
  }, 30000);

  it('refuses an explicit image request, keeps the typed message, and offers to turn Field mode off', async () => {
    power({});
    const h = await setupChatScreen({ engine: 'llama' });
    const { rtl } = h;
    h.render();
    await h.placeImageModel({ backend: 'coreml' });
    await require('../../../src/services/activeModelService').activeModelService.loadImageModel('sd');
    await h.cycleImageMode(); // auto -> ON(force)
    await rtl.waitFor(() => { expect(h.view!.queryByTestId('image-mode-force-badge')).not.toBeNull(); });
    rtl.act(() => { h.useAppStore.getState().updateSettings({ fieldMode: true }); });
    await h.tapSend('a fox in snow');
    const view = h.view!;
    expect(await view.findByText('Image generation is off in Field mode.')).toBeTruthy();
    expect(view.getAllByText('a fox in snow').length).toBeGreaterThan(0); // what was typed stays in the chat
    expect(h.boundary.diffusion.calls.generateImage).toHaveLength(0);
    rtl.fireEvent.press(view.getByText('Turn off Field mode'));
    await rtl.waitFor(() => expect(h.useAppStore.getState().settings.fieldMode).toBe(false));
  }, 40000);

  it('answers a guessed image intent as text: the message stays and no alert shows', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    power({});
    const { rtl } = h;
    h.render();
    await h.placeImageModel({ backend: 'coreml' });
    await require('../../../src/services/activeModelService').activeModelService.loadImageModel('sd');
    rtl.act(() => { h.useAppStore.getState().updateSettings({ fieldMode: true, imageGenerationMode: 'auto', autoDetectMethod: 'pattern' }); });
    await h.send('draw a fox in snow', { text: 'Here is a fox in snow, described in words.' });
    const view = h.view!;
    expect(await view.findByText('Here is a fox in snow, described in words.')).toBeTruthy();
    expect(view.getAllByText('draw a fox in snow').length).toBeGreaterThan(0);
    expect(view.queryByText('Image generation is off in Field mode.')).toBeNull();
    expect(h.boundary.diffusion.calls.generateImage).toHaveLength(0);
  }, 40000);

  it('shows a chip on Home while on, and the chip opens Settings', async () => {
    power({});
    const t = await setup();
    const { rtl, React } = t;
    const home = rtl.render(React.createElement(t.HomeScreen, { navigation: t.nav }));
    expect(home.queryByLabelText('Field mode is on. Open Settings')).toBeNull();
    rtl.act(() => { t.useAppStore.getState().updateSettings({ fieldMode: true }); });
    rtl.fireEvent.press(await home.findByLabelText('Field mode is on. Open Settings'));
    expect(mockNavigate).toHaveBeenCalledWith('SettingsTab');
  }, 30000);

  it('suggests Field mode at 15%, holds Not now until charging is seen, and Turn on switches it on', async () => {
    power({ batteryLevel: 0.15 });
    const t = await setup();
    const { rtl, React } = t;
    const home = rtl.render(React.createElement(t.HomeScreen, { navigation: t.nav }));
    const text = 'Battery at 15%. Turn on Field mode?';
    expect(await home.findByText(text)).toBeTruthy();
    rtl.fireEvent.press(home.getByLabelText('Not now'));
    await rtl.waitFor(() => expect(home.queryByText(text)).toBeNull());
    home.rerender(React.createElement(t.HomeScreen, { navigation: t.nav }));
    expect(home.queryByText(text)).toBeNull();

    power({ batteryLevel: 0.3, batteryState: 'charging' });
    home.rerender(React.createElement(t.HomeScreen, { navigation: t.nav }));
    power({ batteryLevel: 0.15 });
    home.rerender(React.createElement(t.HomeScreen, { navigation: t.nav }));
    rtl.fireEvent.press(await home.findByLabelText('Turn on'));
    await rtl.waitFor(() => expect(t.useAppStore.getState().settings.fieldMode).toBe(true));
    expect(home.queryByText(text)).toBeNull();
  }, 30000);
});
