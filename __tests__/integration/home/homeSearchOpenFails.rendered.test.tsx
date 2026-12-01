/**
 * Home search, a result that will not open (rendered): the user taps a guide on the phone and the PDF viewer
 * refuses it. The tap must say so instead of doing nothing.
 *
 * Real HomeSearchScreen, guide library service and store. Device leaves only: memfs behind react-native-fs, the
 * saved records in AsyncStorage and the document viewer, which this test makes fail.
 */
import { setupChatScreen } from '../../harness/chatHarness';
import { bundledCatalogue } from '../../../src/features/guideLibrary/catalogue';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

const GUIDE = bundledCatalogue.guides[0];

describe('Home search, a result that will not open (rendered)', () => {
  it('tells the user when a guide on the phone fails to open', async () => {
    const { React, rtl } = await setupChatScreen({
      engine: 'llama',
      beforeHome: async (boundary) => {
        const { GUIDE_LIBRARY_DIR } = require('../../../src/features/guideLibrary/guideLibraryService');
        // The guide is on the phone: its file and the record of what it was checked against.
        boundary.fs!.seedFile(`${GUIDE_LIBRARY_DIR}/${GUIDE.id}.pdf`, 64);
        const storage = require('@react-native-async-storage/async-storage');
        await (storage.default ?? storage).setItem('@fieldkit/guide_library', JSON.stringify({ downloaded: { [GUIDE.id]: GUIDE } }));
      },
    });
    const { viewDocument } = require('@react-native-documents/viewer');
    (viewDocument as jest.Mock).mockRejectedValueOnce(new Error('No app can open this'));

    const { HomeSearchScreen } = require('../../../src/screens/HomeSearchScreen');
    const search = rtl.render(React.createElement(HomeSearchScreen));
    rtl.fireEvent.changeText(search.getByTestId('home-search-input'), GUIDE.title);
    await rtl.waitFor(() => { expect(search.getByTestId('home-search-hit-0')).toHaveTextContent(GUIDE.title, { exact: false }); });
    rtl.fireEvent.press(search.getByTestId('home-search-hit-0'));

    await rtl.waitFor(() => { expect(search.getByText("Couldn't open this guide.")).toBeTruthy(); });
    expect(search.getByText('Open failed')).toBeTruthy();
  }, 30000);
});
