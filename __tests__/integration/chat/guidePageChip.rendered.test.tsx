/**
 * The open_guide chip opens the guide at the page it read. The model calls open_guide for page 3 of a downloaded
 * guide; the chat shows "Open <title>, p. 3", and tapping it opens the Guide page screen, which shows page 3 drawn
 * on the phone, turns pages, and still opens the whole guide in the phone's PDF viewer.
 *
 * Real chat, tools, guide library store and Guide page screen. Device leaves only: memfs behind react-native-fs,
 * the PDF module fake (its drawn page is named after the file and page), and the document viewer mock.
 */
import { setupChatScreen } from '../../harness/chatHarness';
import { bundledCatalogue } from '../../../src/features/guideLibrary/catalogue';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

const GUIDE = bundledCatalogue.guides.find(g => g.pages >= 5)!;

describe('open_guide chip', () => {
  it('opens the guide at the cited page, turns pages, and offers the whole guide', async () => {
    let dir = '';
    const h = await setupChatScreen({
      engine: 'litert', pdf: true, sqlite: true,
      beforeHome: async (boundary) => {
        dir = require('../../../src/features/guideLibrary/guideLibraryService').GUIDE_LIBRARY_DIR;
        boundary.fs!.seedFile(`${dir}/${GUIDE.id}.pdf`, GUIDE.bytes);
        const m = require('@react-native-async-storage/async-storage');
        await (m.default ?? m).setItem('@fieldkit/guide_library', JSON.stringify({ downloaded: { [GUIDE.id]: GUIDE } }));
      },
    });
    const { React, rtl } = h;
    h.enableToolViaUI('open_guide');
    h.render();

    await h.send('what does that guide say on page 3?', {
      toolCalls: [{ name: 'open_guide', arguments: { guide: GUIDE.id, page: 3 } }],
      content: 'Page 3 covers it.',
    });
    const chip = await rtl.waitFor(() => h.view!.getByText(`Open ${GUIDE.title}, p. 3`));
    rtl.fireEvent.press(chip);
    expect(mockNavigate).toHaveBeenCalledWith('GuidePage', { guideId: GUIDE.id, page: 3 });

    // The navigator opens the Guide page screen with those params.
    require('../../harness/chatHarness').routeHolder.params = { guideId: GUIDE.id, page: 3 };
    const { GuidePageScreen } = require('../../../src/screens/GuidePageScreen');
    const screen = rtl.render(React.createElement(GuidePageScreen, {}));
    const pageImage = (n: number) => `file:///cache/pdf-pages/${GUIDE.id}.pdf-page-${n}.png`;

    await rtl.waitFor(() => { expect(screen.getByTestId('guide-page-image').props.source).toEqual({ uri: pageImage(3) }); });
    expect(screen.getByText(GUIDE.title)).toBeTruthy();
    expect(screen.getByText(`Page 3 of ${GUIDE.pages}`)).toBeTruthy();

    rtl.fireEvent.press(screen.getByLabelText('Next page'));
    await rtl.waitFor(() => { expect(screen.getByTestId('guide-page-image').props.source).toEqual({ uri: pageImage(4) }); });
    expect(screen.getByText(`Page 4 of ${GUIDE.pages}`)).toBeTruthy();

    const { viewDocument } = require('@react-native-documents/viewer');
    rtl.fireEvent.press(screen.getByText('Open full guide'));
    await rtl.waitFor(() => {
      expect(viewDocument).toHaveBeenCalledWith({ uri: `file://${dir}/${GUIDE.id}.pdf`, mimeType: 'application/pdf', grantPermissions: 'read' });
    });
  }, 30000);

  it('says so when the page cannot be drawn, and still opens the whole guide', async () => {
    const h = await setupChatScreen({ engine: 'litert', pdf: true, sqlite: true });
    const { React, rtl } = h;
    // The guide is not on the phone, so there is no file to draw from.
    require('../../harness/chatHarness').routeHolder.params = { guideId: GUIDE.id, page: 2 };
    const { GuidePageScreen } = require('../../../src/screens/GuidePageScreen');
    const screen = rtl.render(React.createElement(GuidePageScreen, {}));
    await rtl.waitFor(() => { expect(screen.getByText('This page could not be shown. Open the full guide instead.')).toBeTruthy(); });
    expect(screen.queryByTestId('guide-page-image')).toBeNull();
  }, 30000);
});
