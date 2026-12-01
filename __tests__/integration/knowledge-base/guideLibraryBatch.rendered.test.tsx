/**
 * Guide library batch downloads and catalogue refresh (rendered): with no connection "Download all" says so and
 * fetches nothing; a batch ends at the first download that cannot finish; a running batch shows how far it is and
 * can be stopped; the catalogue is fetched on opening at most once a day and never offline.
 *
 * Real GuideLibraryScreen, guide library service and store. Device leaves only: memfs behind react-native-fs
 * (downloadFile serves what each test seeds per URL), the NetInfo fake and the harness.
 */
import { createHash } from 'crypto';
import { setupChatScreen } from '../../harness/chatHarness';
import { CATALOGUE_URL } from '../../../src/features/guideLibrary/catalogue';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

const KNOTS_BODY = '%PDF-1.4 test knots guide body';
const WATER_BODY = '%PDF-1.4 test water guide body, a little longer';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const guide = (id: string, title: string, category: string, body: string) => ({
  id, title, category, publisher: 'Test publisher', year: 2020, licence: 'Public domain',
  licenceNote: 'US government work (17 U.S.C. 105).', url: `https://guides.example.gov/${id}.pdf`,
  bytes: Buffer.byteLength(body), sha256: sha256(body), pages: 12, hasText: true,
});
const KNOTS = guide('test-knots', 'Test knots', 'fieldcraft', KNOTS_BODY);
const WATER = guide('test-water', 'Test water', 'water', WATER_BODY);
const TEST_CATALOGUE = JSON.stringify({
  version: 1, updated: '2026-11-17',
  categories: [{ id: 'fieldcraft', name: 'Fieldcraft and knots' }, { id: 'water', name: 'Water and sanitation' }],
  guides: [KNOTS, WATER],
});

type Opened = Awaited<ReturnType<typeof setupChatScreen>>;
type Fs = NonNullable<Opened['boundary']['fs']>;
const downloadsOf = (fs: Fs, url: string) =>
  (fs.module.downloadFile as jest.Mock).mock.calls.filter(([opts]) => opts.fromUrl === url).length;

let netInfoFake: { setConnected(next: boolean): void };
afterEach(() => { netInfoFake?.setConnected(true); });

/** Boot the app with the test catalogue served (and `seed` applied), then open the Guide library. */
async function openLibrary(opts: { offline?: boolean; seed?: (fs: Fs) => void } = {}) {
  const h = await setupChatScreen({
    engine: 'llama', pdf: true, sqlite: true,
    beforeHome: async (boundary) => {
      ({ netInfoFake } = require('../../harness/netInfoFake'));
      netInfoFake.setConnected(!opts.offline);
      boundary.fs!.seedDownload(CATALOGUE_URL, TEST_CATALOGUE);
      opts.seed?.(boundary.fs!);
    },
  });
  const fs = h.boundary.fs!;
  const { GuideLibraryScreen } = require('../../../src/screens/GuideLibraryScreen');
  const view = h.rtl.render(h.React.createElement(GuideLibraryScreen, {}));
  return { ...h, fs, view };
}

/** Tap Download all, then Download on the question that follows. */
async function startDownloadAll(h: Awaited<ReturnType<typeof openLibrary>>) {
  const { rtl, view } = h;
  await rtl.waitFor(() => { expect(view.getByTestId('guide-library-download-all')).toBeTruthy(); });
  rtl.fireEvent.press(view.getByTestId('guide-library-download-all'));
  await rtl.waitFor(() => { expect(view.getByText('Download all guides?')).toBeTruthy(); });
  const buttons = view.getAllByText('Download');
  rtl.fireEvent.press(buttons[buttons.length - 1]);
}

describe('Guide library batch downloads (rendered)', () => {
  it('with no connection, Download all says so and fetches nothing', async () => {
    const h = await openLibrary({ offline: true, seed: fs => { fs.seedDownload(KNOTS.url, KNOTS_BODY); fs.seedDownload(WATER.url, WATER_BODY); } });
    const { rtl, fs, view } = h;
    // Offline, opening the library did not fetch the catalogue either.
    expect(downloadsOf(fs, CATALOGUE_URL)).toBe(0);
    await startDownloadAll(h);
    await rtl.waitFor(() => { expect(view.getByTestId('guide-library-batch-note')).toHaveTextContent('No connection. Connect to the internet and try again.'); });
    expect(downloadsOf(fs, KNOTS.url)).toBe(0);
    expect(downloadsOf(fs, WATER.url)).toBe(0);
  }, 30000);

  it('ends the batch at the first download that cannot finish', async () => {
    // The first guide's file is not served: like a connection lost mid-way. The second would download.
    const h = await openLibrary({ seed: fs => { fs.seedDownload(WATER.url, WATER_BODY); } });
    const { rtl, fs, view } = h;
    await rtl.waitFor(() => { expect(view.getByText('Test knots')).toBeTruthy(); });
    await startDownloadAll(h);
    await rtl.waitFor(() => { expect(view.getByTestId('guide-library-batch-note')).toHaveTextContent('No connection. 0 of 2 downloaded.'); }, { timeout: 4000 });
    expect(downloadsOf(fs, KNOTS.url)).toBe(1);
    expect(downloadsOf(fs, WATER.url)).toBe(0);
    expect(view.queryByTestId('guide-library-stop')).toBeNull();
  }, 30000);

  it('shows how far a batch is and Stop cancels the download and the rest', async () => {
    const h = await openLibrary({ seed: fs => { fs.seedDownload(KNOTS.url, KNOTS_BODY); fs.seedDownload(WATER.url, WATER_BODY); } });
    const { rtl, fs, view } = h;
    await rtl.waitFor(() => { expect(view.getByText('Test knots')).toBeTruthy(); });
    // The first guide's download does not finish until released.
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const downloadFile = fs.module.downloadFile as jest.Mock;
    const real = downloadFile.getMockImplementation()!;
    downloadFile.mockImplementation((opts: { fromUrl: string }) => {
      const job = real(opts);
      if (opts.fromUrl !== KNOTS.url) return job;
      job.promise.catch(() => {});
      return { jobId: job.jobId, promise: gate.then(() => job.promise) };
    });

    await startDownloadAll(h);
    await rtl.waitFor(() => { expect(view.getByTestId('guide-library-batch')).toHaveTextContent('Downloading 1 of 2'); });
    rtl.fireEvent.press(view.getByTestId('guide-library-stop'));
    expect(fs.module.stopDownload).toHaveBeenCalled();
    release();
    await rtl.waitFor(() => { expect(view.getByTestId('guide-library-batch-note')).toHaveTextContent('Stopped. 0 of 2 downloaded.'); }, { timeout: 4000 });
    expect(downloadsOf(fs, WATER.url)).toBe(0);
    expect(view.queryByTestId('guide-open-test-knots')).toBeNull();
    // Stopping is not a failure: no error on the row, and it can be downloaded again.
    expect(view.queryByText(/didn't finish/)).toBeNull();
    expect(view.getByTestId('guide-download-test-knots')).toBeTruthy();
  }, 30000);

  it('fetches the catalogue on opening once a day, not on every open', async () => {
    const h = await openLibrary();
    const { rtl, fs, view, React } = h;
    await rtl.waitFor(() => { expect(downloadsOf(fs, CATALOGUE_URL)).toBe(1); });
    await rtl.waitFor(() => { expect(view.getByTestId('guide-library-refresh')).not.toBeBusy(); });
    view.unmount();
    const { GuideLibraryScreen } = require('../../../src/screens/GuideLibraryScreen');
    const again = rtl.render(React.createElement(GuideLibraryScreen, {}));
    await rtl.waitFor(() => { expect(again.getByText('Test knots')).toBeTruthy(); });
    await new Promise(r => setTimeout(r, 200));
    expect(downloadsOf(fs, CATALOGUE_URL)).toBe(1);
    // The refresh button still fetches.
    rtl.fireEvent.press(again.getByTestId('guide-library-refresh'));
    await rtl.waitFor(() => { expect(downloadsOf(fs, CATALOGUE_URL)).toBe(2); });
  }, 30000);
});
