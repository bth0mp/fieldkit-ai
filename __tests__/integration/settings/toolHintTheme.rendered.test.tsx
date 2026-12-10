/**
 * The too-many-tools hint in the theme's colours (rendered): with more than three tools on, the Tools screen's
 * hint border, icon and Got it button are the theme's amber (`trending`), red in the Night theme, never the fixed
 * amber that ignored the theme.
 * Real stack: ToolsScreen, the app store and the theme hook. Device leaves only: navigation.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

import { ToolsScreen } from '../../../src/screens/ToolsScreen';
import { useAppStore } from '../../../src/stores/appStore';
import { COLORS_LIGHT, COLORS_NIGHT } from '../../../src/theme/palettes';

const FOUR_TOOLS = ['web_search', 'calculator', 'get_current_datetime', 'get_device_info'];

function hintColours(themeMode: 'light' | 'night') {
  useAppStore.setState({ themeMode, toolCountHintDismissed: false });
  useAppStore.setState(s => ({ settings: { ...s.settings, enabledTools: FOUR_TOOLS } }));
  const screen = render(<ToolsScreen />);
  const text = screen.getByText(/Too many tools can confuse the model/);
  let banner: any = text;
  while (banner && StyleSheet.flatten(banner.props.style)?.borderWidth !== 1) banner = banner.parent;
  const icon = banner.findAll((n: any) => n.props.name === 'alert-circle')[0];
  return { border: StyleSheet.flatten(banner.props.style).borderColor, icon: icon.props.color };
}

describe('Too many tools hint', () => {
  it('is the theme amber in the light theme', () => {
    expect(hintColours('light')).toEqual({ border: COLORS_LIGHT.trending, icon: COLORS_LIGHT.trending });
  });

  it('is red in the Night theme', () => {
    expect(hintColours('night')).toEqual({ border: COLORS_NIGHT.trending, icon: COLORS_NIGHT.trending });
  });
});
