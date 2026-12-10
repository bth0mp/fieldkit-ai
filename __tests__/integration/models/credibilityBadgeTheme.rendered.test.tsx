/**
 * Model credibility badges in the theme's colours (rendered): in the red Night theme a model's Verified badge is
 * the night accent and its Community badge the night muted red, not the fixed purple and slate they used to be.
 * Real stack: ModelCard, the app store and the theme hook.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ModelCard } from '../../../src/components/ModelCard';
import { useAppStore } from '../../../src/stores/appStore';
import { COLORS_NIGHT } from '../../../src/theme/palettes';
import type { ModelSource } from '../../../src/types';

describe('Model credibility badges', () => {
  it("paints a model's Verified and Community badges red, not purple and grey", () => {
    useAppStore.setState({ themeMode: 'night' });
    const model = (source: ModelSource, name: string) => ({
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
});
