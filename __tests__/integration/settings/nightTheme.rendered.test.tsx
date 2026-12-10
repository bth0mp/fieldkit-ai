/**
 * Night (red) theme (rendered): choosing it in Settings paints the screen with the night tokens.
 * Real stack: SettingsScreen, the app store and the theme hook. Device leaves only: navigation.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: () => {}, setOptions: () => {}, addListener: () => () => {}, getParent: () => undefined }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
  CommonActions: { reset: jest.fn() },
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

import { SettingsScreen } from '../../../src/screens/SettingsScreen';
import { useAppStore } from '../../../src/stores/appStore';
import { COLORS_NIGHT } from '../../../src/theme/palettes';

describe('Night (red) theme', () => {
  it("paints First aid's Vibrate switch red too: no platform teal thumb", () => {
    useAppStore.setState({ themeMode: 'night' });
    const { FirstAidScreen } = require('../../../src/screens/FirstAidScreen');
    const screen = render(<FirstAidScreen />);
    const vibrate = screen.getByLabelText('Vibrate with each beat');
    // On: the thumb is the night background on the night accent; off: a muted red.
    expect(vibrate.props.thumbTintColor ?? vibrate.props.thumbColor).toBe(COLORS_NIGHT.background);
    expect(vibrate.props.onTintColor ?? vibrate.props.trackColor?.true).toBe(COLORS_NIGHT.primary);
    fireEvent(vibrate, 'valueChange', false);
    expect(screen.getByLabelText('Vibrate with each beat').props.thumbTintColor ?? screen.getByLabelText('Vibrate with each beat').props.thumbColor).toBe(COLORS_NIGHT.textMuted);
  });

  beforeEach(() => { useAppStore.setState({ themeMode: 'light' }); });

  it('paints Settings with the night tokens after choosing Night (red)', () => {
    const screen = render(<SettingsScreen />);
    fireEvent.press(screen.getByLabelText('Night (red)'));

    expect(useAppStore.getState().themeMode).toBe('night');
    expect(screen.getByText('Night (red)')).toBeTruthy();
    const title = StyleSheet.flatten(screen.getByText('Settings').props.style);
    expect(title.color).toBe(COLORS_NIGHT.text);
    const flat = (n: any): { backgroundColor?: string } => StyleSheet.flatten(n.props.style) ?? {};
    let node: any = screen.getByText('Settings');
    let bg: string | undefined;
    while (node && !bg) { bg = flat(node)?.backgroundColor; node = node.parent; }
    expect(bg).toBeDefined();
    expect([COLORS_NIGHT.background, COLORS_NIGHT.surface]).toContain(bg);
  });
});
