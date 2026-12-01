/**
 * Remote servers, Scan Network (rendered): a server found on the network is offered, and added only
 * when the user taps Add. Real screen, LAN scan, server store and server manager. Device leaves only:
 * the phone's address and the network transport (fetch).
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

jest.mock('react-native-device-info', () => ({
  getIpAddress: jest.fn(async () => '192.168.1.20'),
  isEmulator: jest.fn(async () => false),
  getTotalMemory: jest.fn(() => Promise.resolve(8 * 1024 * 1024 * 1024)),
  getUsedMemory: jest.fn(() => Promise.resolve(4 * 1024 * 1024 * 1024)),
  getFreeDiskStorage: jest.fn(() => Promise.resolve(50 * 1024 * 1024 * 1024)),
  getModel: jest.fn(() => 'Test Device'),
  getSystemName: jest.fn(() => 'Android'),
  getSystemVersion: jest.fn(() => '13'),
  getDeviceId: jest.fn(() => 'test-device-id'),
  getHardware: jest.fn(() => Promise.resolve('unknown')),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useIsFocused: () => true, useFocusEffect: () => {},
}));

import { RemoteServersScreen } from '../../../src/screens/RemoteServersScreen';
import { useRemoteServerStore } from '../../../src/stores';

jest.setTimeout(60000);

const SERVER = 'http://192.168.1.50:1234';

describe('Remote servers, a server found by Scan Network (rendered)', () => {
  const realFetch = global.fetch;
  beforeEach(() => {
    useRemoteServerStore.setState({ servers: [], serverHealth: {}, discoveredModels: {} });
    global.fetch = jest.fn((url: string) => (
      String(url).startsWith(`${SERVER}/v1/models`)
        ? Promise.resolve({ status: 200, ok: true, json: async () => ({ data: [{ id: 'm1' }] }) })
        : Promise.reject(new Error('nothing here'))
    )) as unknown as typeof fetch;
  });
  afterEach(() => { global.fetch = realFetch; });

  it('offers the server and adds it only after the user taps Add', async () => {
    const ui = render(<RemoteServersScreen />);

    fireEvent.press(ui.getAllByText('Scan Network')[0]);

    expect(await ui.findByText('Server found', {}, { timeout: 50000 })).toBeTruthy();
    expect(ui.getByText(/Found on your network: LM Studio/)).toBeTruthy();
    expect(useRemoteServerStore.getState().servers).toHaveLength(0);

    fireEvent.press(ui.getByText('Add'));
    await waitFor(() => { expect(useRemoteServerStore.getState().servers).toHaveLength(1); });
    expect(useRemoteServerStore.getState().servers[0].endpoint).toBe(SERVER);
  });

  it('adds nothing when the user taps Not now', async () => {
    const ui = render(<RemoteServersScreen />);

    fireEvent.press(ui.getAllByText('Scan Network')[0]);
    await ui.findByText('Server found', {}, { timeout: 50000 });
    fireEvent.press(ui.getByText('Not now'));

    expect(useRemoteServerStore.getState().servers).toHaveLength(0);
  });
});
