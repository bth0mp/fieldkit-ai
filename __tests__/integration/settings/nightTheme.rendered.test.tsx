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
  it("paints a model's Verified and Community badges red, not purple and grey", () => {
    useAppStore.setState({ themeMode: 'night' });
    const { ModelCard } = require('../../../src/components/ModelCard');
    const model = (source: string, name: string) => ({
      id: `org/${name}`, name, author: 'org', description: '', downloads: 1, likes: 0, tags: [], lastModified: '', files: [],
      credibility: { source, isOfficial: false, isVerifiedQuantizer: source === 'verified-quantizer', verifiedBy: 'org' },
    });
    const screen = render(<>
      <ModelCard model={model('verified-quantizer', 'Quantized')} compact />
      <ModelCard model={model('community', 'Shared')} compact />
    </>);
    expect(StyleSheet.flatten(screen.getByText('Verified').props.style).color).toBe(COLORS_NIGHT.primary);
    expect(StyleSheet.flatten(screen.getByText('Community').props.style).color).toBe(COLORS_NIGHT.textMuted);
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
