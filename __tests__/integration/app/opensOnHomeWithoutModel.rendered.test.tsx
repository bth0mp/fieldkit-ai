/**
 * Launch with no model (rendered): a user who finished onboarding but has no downloaded model (friends who only
 * want the guides, first aid, calculators and checklists) opens on Home every time, not on the model download
 * screen. Home's Assistant card still offers a way to add a server or browse models.
 *
 * Real AppNavigator in a real NavigationContainer, real Home screen and stores. Device leaves only:
 * installNativeBoundary, AsyncStorage as the phone's storage, and fetch as the network.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => jest.requireActual('@react-navigation/native'));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

const TIMEOUT = { timeout: 4000 };

describe('Launch with no model (rendered)', () => {
  it('opens on Home, with the way to get a model on the Assistant card, not on the download screen', async () => {
    installNativeBoundary({ llama: true, fs: true });
    (global as unknown as { fetch: unknown }).fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
    const AsyncStorage = require('@react-native-async-storage/async-storage').default
      ?? require('@react-native-async-storage/async-storage');
    await AsyncStorage.clear();
    const { useAppStore } = require('../../../src/stores');
    useAppStore.setState({
      hasCompletedOnboarding: true,
      downloadedModels: [],
      checklistDismissed: true,
      shownSpotlights: { input: true, voiceHint: true, imageSettings: true },
    });

    const React = require('react');
    const rtl = requireRTL();
    const { NavigationContainer } = require('@react-navigation/native');
    const { AppNavigator } = require('../../../src/navigation/AppNavigator');
    const ui = rtl.render(React.createElement(NavigationContainer, null, React.createElement(AppNavigator)));

    await rtl.waitFor(() => expect(ui.getByTestId('home-screen')).toBeTruthy(), TIMEOUT);
    expect(ui.queryByTestId('model-download-screen')).toBeNull();
    expect(ui.getByText('Add a remote server or download a model to start chatting')).toBeTruthy();
    expect(ui.getByTestId('browse-models-button')).toBeTruthy();

    ui.unmount();
  }, 30000);
});
