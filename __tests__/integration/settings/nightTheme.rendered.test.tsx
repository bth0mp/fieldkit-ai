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
import { COLORS_DARK, COLORS_NIGHT } from '../../../src/theme/palettes';

describe('Night (red) theme', () => {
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

  it('repaints Settings when going from Dark to Night (red), both dark themes', () => {
    useAppStore.setState({ themeMode: 'dark' });
    const screen = render(<SettingsScreen />);
    expect(StyleSheet.flatten(screen.getByText('Settings').props.style).color).toBe(COLORS_DARK.text);

    fireEvent.press(screen.getByLabelText('Night (red)'));
    expect(StyleSheet.flatten(screen.getByText('Settings').props.style).color).toBe(COLORS_NIGHT.text);
    expect(StyleSheet.flatten(screen.getByText('Appearance').props.style).color).toBe(COLORS_NIGHT.text);

    fireEvent.press(screen.getByLabelText('Dark'));
    expect(StyleSheet.flatten(screen.getByText('Settings').props.style).color).toBe(COLORS_DARK.text);
  });
});
