/**
 * Home, a server found on the network (rendered): Home offers it and adds it only when the user taps Add.
 *
 * Real HomeScreen, LAN scan, server store and server manager. Device leaves only: the phone's address and
 * the network transport (fetch), plus what setupChatScreen installs and the navigation mock.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const makeNav = () => ({ navigate: jest.fn(), goBack: () => {}, setOptions: () => {}, addListener: () => () => {} });
const SERVER = 'http://192.168.1.50:1234';

/** Puts the phone on 192.168.1.x and answers /v1/models at SERVER only; every other address is silent. */
function installNetwork(): void {
  const DeviceInfo = require('react-native-device-info');
  DeviceInfo.isEmulator = jest.fn(async () => false);
  DeviceInfo.getIpAddress = jest.fn(async () => '192.168.1.20');
  global.fetch = jest.fn((url: string) => (
    String(url).startsWith(`${SERVER}/v1/models`)
      ? Promise.resolve({ status: 200, ok: true, json: async () => ({ data: [{ id: 'm1' }] }) })
      : Promise.reject(new Error('nothing here'))
  )) as unknown as typeof fetch;
}

/** Home starts the scan about 3 seconds after it opens. Polling the screen meanwhile would stall the scan's
 *  500 ms probe timers, so wait quietly first. */
const settleScan = (): Promise<void> => new Promise(r => setTimeout(r, 7000));

describe('Home, a server found on the network (rendered)', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('offers a new server and adds it only after the user taps Add', async () => {
    const { React, rtl } = await setupChatScreen({ engine: 'llama' });
    installNetwork();
    const { useRemoteServerStore } = require('../../../src/stores/remoteServerStore');
    const { HomeScreen } = require('../../../src/screens/HomeScreen');

    const home = rtl.render(React.createElement(HomeScreen, { navigation: makeNav() }));

    await settleScan();
    await rtl.waitFor(() => { expect(home.getByText('Server found')).toBeTruthy(); }, { timeout: 15000, interval: 1000 });
    expect(home.getByText(/LM Studio/)).toBeTruthy();
    expect(useRemoteServerStore.getState().servers).toHaveLength(0);

    rtl.fireEvent.press(home.getByText('Add'));
    await rtl.waitFor(() => { expect(useRemoteServerStore.getState().servers).toHaveLength(1); });
    expect(useRemoteServerStore.getState().servers[0].endpoint).toBe(SERVER);
  }, 40000);

  it('keeps a saved server at its address until the user accepts the new one', async () => {
    const { React, rtl } = await setupChatScreen({ engine: 'llama' });
    installNetwork();
    const { useRemoteServerStore } = require('../../../src/stores/remoteServerStore');
    const { remoteServerManager } = require('../../../src/services');
    const saved = await remoteServerManager.addServer({
      name: 'Desk PC', endpoint: 'http://192.168.1.77:1234', providerType: 'openai-compatible',
    });
    const { HomeScreen } = require('../../../src/screens/HomeScreen');

    const home = rtl.render(React.createElement(HomeScreen, { navigation: makeNav() }));

    await settleScan();
    await rtl.waitFor(() => { expect(home.getByText('Server moved?')).toBeTruthy(); }, { timeout: 15000, interval: 1000 });
    expect(home.getByText('Desk PC may have moved to 192.168.1.50:1234. Use the new address?')).toBeTruthy();
    const endpointOf = () => useRemoteServerStore.getState().servers.find((s: { id: string }) => s.id === saved.id).endpoint;
    expect(endpointOf()).toBe('http://192.168.1.77:1234');

    rtl.fireEvent.press(home.getByText('Use new address'));
    await rtl.waitFor(() => { expect(endpointOf()).toBe(SERVER); });
  }, 40000);
});
