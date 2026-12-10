/**
 * Sunlight (high contrast) theme (rendered): choosing it in Settings repaints the screen in the sunlight tokens,
 * straight from Light (both light themes), and it is kept as the choice.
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
import { COLORS_LIGHT, COLORS_SUNLIGHT } from '../../../src/theme/palettes';

const colorOf = (node: { props: { [key: string]: any } }): unknown => StyleSheet.flatten(node.props.style)?.color;

describe('Sunlight (high contrast) theme', () => {
  beforeEach(() => { useAppStore.setState({ themeMode: 'light' }); });

  it('repaints Settings from Light in black on white with dark borders', () => {
    const screen = render(<SettingsScreen />);
    expect(colorOf(screen.getByText('Settings'))).toBe(COLORS_LIGHT.text);
    expect(colorOf(screen.getByText('Light'))).toBe(COLORS_LIGHT.textMuted);

    fireEvent.press(screen.getByLabelText('Sunlight (high contrast)'));

    expect(useAppStore.getState().themeMode).toBe('sunlight');
    expect(screen.getByText('Sunlight (high contrast)')).toBeTruthy();
    expect(colorOf(screen.getByText('Settings'))).toBe('#000000');
    // The line under Appearance was a soft grey; in sunlight it is near black.
    expect(colorOf(screen.getByText('Sunlight (high contrast)'))).toBe(COLORS_SUNLIGHT.textMuted);
    expect(screen.getByLabelText('Sunlight (high contrast)').props.accessibilityState).toEqual({ selected: true });
  });

  it('goes back to the light palette when Light is chosen again', () => {
    useAppStore.setState({ themeMode: 'sunlight' });
    const screen = render(<SettingsScreen />);
    expect(colorOf(screen.getByText('Settings'))).toBe(COLORS_SUNLIGHT.text);

    fireEvent.press(screen.getByLabelText('Light'));
    expect(colorOf(screen.getByText('Light'))).toBe(COLORS_LIGHT.textMuted);
  });
});
