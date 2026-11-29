/**
 * A scan that finds nothing says why: off Wi-Fi it says the phone has no network to scan.
 * The device boundary is faked: the phone's IP address (device info) and fetch.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

jest.mock('react-native-device-info', () => ({
  getIpAddress: jest.fn(),
  isEmulator: jest.fn(() => Promise.resolve(false)),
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

jest.setTimeout(60000);

const setIp = (ip: string | null) => {
  (require('react-native-device-info').getIpAddress as jest.Mock).mockImplementation(async () => ip);
};

beforeEach(() => {
  // No server answers any probe.
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async () => {
    throw new Error('Network request failed');
  });
});

describe('Scan Network with nothing found', () => {
  it('off Wi-Fi, says the phone is not on Wi-Fi', async () => {
    setIp('0.0.0.0');
    const { getAllByText, findByText } = render(<RemoteServersScreen />);
    fireEvent.press(getAllByText('Scan Network')[0]);
    expect(await findByText('No Servers Found')).toBeTruthy();
    expect(await findByText("This phone isn't on Wi-Fi, so there was no network to scan. Join a Wi-Fi network and scan again.")).toBeTruthy();
  });

  it('on Wi-Fi, keeps the old message', async () => {
    setIp('192.168.1.20');
    const { getAllByText, findByText, queryByText } = render(<RemoteServersScreen />);
    fireEvent.press(getAllByText('Scan Network')[0]);
    await waitFor(() => expect(queryByText('No Servers Found')).toBeTruthy(), { timeout: 50000 });
    expect(await findByText(/No LLM servers were found on your local network/)).toBeTruthy();
    expect(queryByText(/isn't on Wi-Fi/)).toBeNull();
  });
});
