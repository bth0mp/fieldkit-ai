/**
 * First run: what the welcome slides say, that a LAN scan only lists servers until the user taps one, and
 * what the model screen offers with no connection.
 *
 * Fakes at the device boundary only: safe-area, NetInfo (harness), device-info + fetch (the LAN transport).
 * The real screens, stores, services and discovery run.
 */
import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => {
  const mockReact = require('react');
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
    SafeAreaInsetsContext: mockReact.createContext(insets),
    SafeAreaFrameContext: mockReact.createContext({ x: 0, y: 0, width: 390, height: 844 }),
    useSafeAreaInsets: () => insets,
    initialWindowMetrics: { frame: { x: 0, y: 0, width: 390, height: 844 }, insets },
  };
});

import { OnboardingScreen } from '../../../src/screens/OnboardingScreen';
import { ModelDownloadScreen } from '../../../src/screens/ModelDownloadScreen';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { netInfoFake } from '../../harness/netInfoFake';
import { resetStores } from '../../utils/testHelpers';

const SERVER_ENDPOINT = 'http://192.168.1.50:1234';
const navigation = { replace: jest.fn(), navigate: jest.fn(), goBack: jest.fn() } as any;

function installFetch(): void {
  const modelsBody = { object: 'list', data: [{ id: 'server-llama-3-8b', object: 'model', owned_by: 'local' }] };
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async (input: string) => {
    const url = String(input);
    if (url.startsWith(SERVER_ENDPOINT) && url.includes('/v1/models')) {
      return { ok: true, status: 200, json: async () => modelsBody };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  });
}

describe('First run', () => {
  const realFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    resetStores();
    useRemoteServerStore.setState({ servers: [], serverHealth: {}, discoveredModels: {} });
    netInfoFake.setConnected(true);
    const DeviceInfo = require('react-native-device-info');
    DeviceInfo.isEmulator = jest.fn(async () => false);
    DeviceInfo.getIpAddress = jest.fn(async () => '192.168.1.42');
  });

  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = realFetch;
  });

  it('welcome slides describe the field assistant and carry the honest line, with no Apple terms', async () => {
    installFetch();
    const ui = render(<OnboardingScreen navigation={navigation} />);

    expect(ui.getByText('OFFLINE')).toBeTruthy();
    expect(ui.getByText(/names the page/)).toBeTruthy();
    expect(ui.getByText(/needs no model/)).toBeTruthy();
    expect(ui.getByText(/Answers can be wrong. In an emergency, call for help first./)).toBeTruthy();
    expect(ui.queryByText(/Metal|Neural Engine|imagine a cat/)).toBeNull();

    // The welcome screen scans nothing and adds no server.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect((global.fetch as jest.Mock)).not.toHaveBeenCalled();
    expect(useRemoteServerStore.getState().servers).toHaveLength(0);
  });

  it('a server the scan finds is listed, and added only when the user taps Connect', async () => {
    installFetch();
    const ui = render(<ModelDownloadScreen navigation={navigation} />);
    await waitFor(() => { expect(ui.queryByText('Scan Network')).not.toBeNull(); }, { timeout: 5000 });

    await act(async () => {
      fireEvent.press(ui.getByText('Scan Network'));
      await new Promise((r) => setTimeout(r, 0));
    });

    await waitFor(() => { expect(ui.queryByText('Found on your network. Tap Connect to add one.')).not.toBeNull(); }, { timeout: 5000 });
    expect(ui.queryByText(/LM Studio \(192/)).not.toBeNull();
    expect(useRemoteServerStore.getState().servers).toHaveLength(0);

    await act(async () => {
      fireEvent.press(ui.getByText('Connect'));
      await new Promise((r) => setTimeout(r, 0));
    });

    await waitFor(() => { expect(useRemoteServerStore.getState().servers).toHaveLength(1); }, { timeout: 5000 });
    expect(useRemoteServerStore.getState().servers[0].endpoint).toBe(SERVER_ENDPOINT);
  });

  it('with no connection the model screen says so and Continue reaches the app', async () => {
    installFetch();
    netInfoFake.setConnected(false);
    const ui = render(<ModelDownloadScreen navigation={navigation} />);

    await waitFor(() => { expect(ui.queryByTestId('model-download-offline-note')).not.toBeNull(); }, { timeout: 5000 });
    expect(ui.getByText(/No connection. You can download a model later from Models./)).toBeTruthy();
    expect(ui.queryByText('Limited Compatibility')).toBeNull();

    fireEvent.press(ui.getByText('Continue to the app'));
    expect(navigation.replace).toHaveBeenCalledWith('Main');
  });

  describe('the curated on-device model (Android)', () => {
    const { Platform } = require('react-native');
    const realOS = Platform.OS;
    afterEach(() => { Platform.OS = realOS; });

    async function modelCardOn(totalGB: number) {
      Platform.OS = 'android';
      const DeviceInfo = require('react-native-device-info');
      DeviceInfo.getTotalMemory = jest.fn(async () => totalGB * 1024 ** 3);
      // The phone's memory is read once and kept; a new phone (test) reads it again.
      await require('../../../src/services/hardware').hardwareService.refreshMemoryInfo();
      installFetch();
      const ui = render(<ModelDownloadScreen navigation={navigation} />);
      await waitFor(() => { expect(ui.getByText('Gemma 4 E4B')).toBeTruthy(); }, { timeout: 5000 });
      const { within } = require('@testing-library/react-native');
      let card = ui.getByText('Gemma 4 E4B');
      while (!String(card.props.testID ?? '').startsWith('litert-model-')) card = card.parent!;
      return within(card);
    }

    it('is not called Recommended on a phone it says it will not run on', async () => {
      const card = await modelCardOn(4);
      expect(card.getByText(/^Won't run/)).toBeTruthy();
      expect(card.queryByText('Recommended')).toBeNull();
    });

    it('is called Recommended on a phone it runs on', async () => {
      const card = await modelCardOn(12);
      expect(card.queryByText(/^Won't run/)).toBeNull();
      expect(card.getByText('Recommended')).toBeTruthy();
    });
  });

  it('with a connection there is no offline note, and Skip for Now stays', async () => {
    installFetch();
    const ui = render(<ModelDownloadScreen navigation={navigation} />);
    await waitFor(() => { expect(ui.queryByText('Network Models')).not.toBeNull(); }, { timeout: 5000 });
    expect(ui.queryByTestId('model-download-offline-note')).toBeNull();
    expect(ui.queryByText('Skip for Now')).not.toBeNull();
  });
});
