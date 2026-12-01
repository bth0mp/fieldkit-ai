/**
 * Icon-only buttons on the Gallery say what a tap does, so a screen reader can announce them.
 *
 * The close, select and delete buttons show only an icon. One generated image is seeded; the real
 * Gallery is mounted, the buttons are found by their labels and used through real presses.
 *
 * Real GalleryScreen, stores and services. Fakes only at the device boundary (chatHarness).
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

jest.setTimeout(30000);

describe('Gallery icon-only buttons are labelled (rendered)', () => {
  it('finds Close, Select images and the selection buttons by label', async () => {
    const t = await setupChatScreen({ engine: 'llama' });
    const { useAppStore } = require('../../../src/stores');
    const now = new Date().toISOString();
    t.boundary.diffusion.seedImage('lighthouse');
    useAppStore.setState({
      generatedImages: [{
        id: 'lighthouse', prompt: 'A lighthouse', imagePath: '/generated_images/lighthouse.png',
        width: 512, height: 512, steps: 8, seed: 1, modelId: 'sd', createdAt: now,
      }],
    });

    const { GalleryScreen } = require('../../../src/screens/GalleryScreen');
    const gallery = t.rtl.render(t.React.createElement(GalleryScreen));
    await t.rtl.waitFor(() => { expect(gallery.getByLabelText('Open image')).toBeTruthy(); });
    expect(gallery.getByLabelText('Close').props.accessibilityRole).toBe('button');

    t.rtl.fireEvent.press(gallery.getByLabelText('Select images'));
    expect(gallery.getByLabelText('Cancel selection')).toBeTruthy();
    expect(gallery.getByLabelText('Delete selected images')).toBeTruthy();
    expect(gallery.getByLabelText('Select image')).toBeTruthy();

    t.rtl.fireEvent.press(gallery.getByLabelText('Select image'));
    expect(gallery.getByLabelText('Deselect image')).toBeTruthy();
    gallery.unmount();
  });
});
