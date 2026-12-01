/**
 * Guide library, a download cut off by closing the app (rendered): the unfinished download stays on the phone, the
 * guide shows as not downloaded after the next launch, and tapping Download again asks the server for the rest
 * (a Range request from the saved size) and ends with the checked guide on the phone.
 *
 * Real GuideLibraryScreen, guide library service and store, started twice (the second launch is a fresh module graph
 * over the same phone). Device leaves only: memfs behind react-native-fs, whose server honours Range when seeded
 * with `ranged`, and the harness.
 */
import { createHash } from 'crypto';
import { setupChatScreen } from '../../harness/chatHarness';
import { requireRTL } from '../../harness/nativeBoundary';
import { CATALOGUE_URL } from '../../../src/features/guideLibrary/catalogue';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

const KNOTS_BODY = '%PDF-1.4 test knots guide body';
const CUT_AT = 12;
const DIDNT_FINISH = "The download didn't finish. Check your connection and try again.";
const KNOTS = {
  id: 'test-knots', title: 'Test knots', category: 'fieldcraft', publisher: 'Test publisher', year: 2020,
  licence: 'Public domain', licenceNote: 'US government work (17 U.S.C. 105).', url: 'https://guides.example.gov/test-knots.pdf',
  bytes: Buffer.byteLength(KNOTS_BODY), sha256: createHash('sha256').update(KNOTS_BODY).digest('hex'), pages: 12, hasText: true,
};
const TEST_CATALOGUE = JSON.stringify({
  version: 1, updated: '2099-01-01', categories: [{ id: 'fieldcraft', name: 'Fieldcraft and knots' }], guides: [KNOTS],
});

describe('Guide library resumes a download cut off by a restart (rendered)', () => {
  it('keeps the part over a cold start, then Download asks for the rest and the guide is checked and kept', async () => {
    let dir = '';
    const h = await setupChatScreen({
      engine: 'llama', pdf: true, sqlite: true,
      beforeHome: async (boundary) => {
        dir = require('../../../src/features/guideLibrary/guideLibraryService').GUIDE_LIBRARY_DIR;
        boundary.fs!.seedDownload(CATALOGUE_URL, TEST_CATALOGUE);
        // The connection drops after the first CUT_AT bytes.
        boundary.fs!.seedDownload(KNOTS.url, { failAfter: KNOTS_BODY.slice(0, CUT_AT) });
      },
    });
    const fs = h.boundary.fs!;
    const exists = fs.module.exists as (p: string) => Promise<boolean>;
    const part = `${dir}/test-knots.pdf.part`;

    // Launch 1: start the download; it is cut off.
    const first = h.rtl.render(h.React.createElement(require('../../../src/screens/GuideLibraryScreen').GuideLibraryScreen, {}));
    await h.rtl.waitFor(() => { expect(first.getByText('Test knots')).toBeTruthy(); }, { timeout: 4000 });
    h.rtl.fireEvent.press(first.getByTestId('guide-download-test-knots'));
    await h.rtl.waitFor(() => { expect(first.getByText(DIDNT_FINISH)).toBeTruthy(); }, { timeout: 4000 });
    expect(await exists(part)).toBe(true);
    first.unmount();

    // Launch 2: the app was closed. Fresh modules over the same phone; the library starts and reads the disk.
    jest.resetModules();
    const React = require('react');
    const rtl = requireRTL();
    const { GuideLibraryScreen } = require('../../../src/screens/GuideLibraryScreen');
    const view = rtl.render(React.createElement(GuideLibraryScreen, {}));
    await rtl.waitFor(() => { expect(view.getByText('Test knots')).toBeTruthy(); }, { timeout: 4000 });
    await rtl.waitFor(() => { expect(view.getByTestId('guide-library-refresh')).not.toBeBusy(); }, { timeout: 4000 });
    // The part survived the start-up sweep, and the guide does not claim to be downloaded.
    expect(await exists(part)).toBe(true);
    expect(view.queryByTestId('guide-open-test-knots')).toBeNull();
    expect(view.getByTestId('guide-download-test-knots')).toBeTruthy();

    // The server now honours Range. Tapping Download asks for the rest, from where the part stopped.
    fs.seedDownload(KNOTS.url, { ranged: KNOTS_BODY });
    rtl.fireEvent.press(view.getByTestId('guide-download-test-knots'));
    await rtl.waitFor(() => { expect(view.getByTestId('guide-open-test-knots')).toBeTruthy(); }, { timeout: 4000 });
    const requests = (fs.module.downloadFile as jest.Mock).mock.calls.filter(([o]) => o.fromUrl === KNOTS.url);
    expect(requests.at(-1)![0].headers).toEqual({ Range: `bytes=${CUT_AT}-` });
    // The finished file is the whole, checked guide, and no part is left.
    expect(await exists(part)).toBe(false);
    expect((fs.module.hash as jest.Mock).mock.calls.some(([p]) => p === part)).toBe(true);
    expect((await (fs.module.stat as (p: string) => Promise<{ size: number }>)(`${dir}/test-knots.pdf`)).size).toBe(KNOTS.bytes);
  }, 30000);
});
