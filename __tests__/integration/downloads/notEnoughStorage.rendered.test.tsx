import { installNativeBoundary, requireRTL, GB } from '../../harness/nativeBoundary';

// Storage journeys. (1) A download that failed for lack of storage can be retried from the Download
// Manager. (2) On the file list, a file bigger than the free space says so before the tap, and
// tapping Download starts nothing and explains why.
const modelId = 'ibm-granite/granite-4.0-micro-GGUF';
const bigFile = 'granite-4.0-micro-Q8_0.gguf';
const smallFile = 'granite-4.0-micro-Q4_K_M.gguf';

describe('not enough storage', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('shows Retry on a download that failed because the disk was full', async () => {
    installNativeBoundary({ download: true, fs: true, ram: { platform: 'ios', totalBytes: 8 * GB, availBytes: 6 * GB } });
    const React = require('react');
    const { render, waitFor } = requireRTL();
    const { useDownloadStore } = require('../../../src/stores/downloadStore');
    const { DownloadManagerScreen } = require('../../../src/screens/DownloadManagerScreen');

    useDownloadStore.getState().add({
      modelKey: 'author/model.gguf', downloadId: 'dl-main', modelId: 'author/model', fileName: 'model.gguf',
      quantization: 'Q4_K_M', modelType: 'text', status: 'failed', bytesDownloaded: 100 * 1024 ** 2,
      totalBytes: 1000 * 1024 ** 2, combinedTotalBytes: 1000 * 1024 ** 2, progress: 0.1, createdAt: 1,
      errorMessage: 'Not enough storage. Free up space and retry.', errorCode: 'disk_full',
    });

    const view = render(React.createElement(DownloadManagerScreen, {}));
    await waitFor(() => expect(view.queryByText(/model\.gguf/)).not.toBeNull());
    expect(view.getByText(/Not enough storage/)).toBeTruthy();
    expect(view.getByTestId('failed-retry-button')).toBeTruthy();
    view.unmount();
  });

  it('says what a file needs against what is free, and does not start a download that cannot fit', async () => {
    const boundary = installNativeBoundary({ download: true, fs: true, ram: { platform: 'ios', totalBytes: 12 * GB, availBytes: 8 * GB } });
    boundary.fs!.setFreeSpace(1.2 * GB);
    const sizes: Record<string, number> = { [bigFile]: 2.9 * GB, [smallFile]: 0.4 * GB };
    global.fetch = async input => {
      const url = String(input);
      const body = url.includes('/tree/main')
        ? Object.entries(sizes).map(([path, size]) => ({ type: 'file', path, size }))
        : url.includes('search=granite')
          ? [{ id: modelId, author: 'ibm-granite', downloads: 1000, likes: 20, tags: ['gguf'] }]
          : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    };
    const React = require('react');
    const rtl = requireRTL();
    const { registerCoreDownloadProviders } = require('../../../src/services/modelDownloadService/registerProviders');
    const { ModelsScreen } = require('../../../src/screens/ModelsScreen');
    registerCoreDownloadProviders();
    // The phone's RAM is read once at app start; read it so the 2.9 GB file counts as one that runs.
    await require('../../../src/services/hardware').hardwareService.getDeviceInfo();

    const screen = rtl.render(React.createElement(ModelsScreen, {}));
    rtl.fireEvent.changeText(screen.getByTestId('search-input'), 'granite');
    rtl.fireEvent(screen.getByTestId('search-input'), 'submitEditing');
    await rtl.waitFor(() => expect(screen.getByText('granite-4.0-micro-GGUF')).toBeTruthy());
    rtl.fireEvent.press(screen.getByText('granite-4.0-micro-GGUF'));
    await rtl.waitFor(() => expect(screen.getByText('Needs 2.9 GB, 1.2 GB free')).toBeTruthy());

    // Only the file that does not fit carries the line.
    expect(screen.getAllByText(/^Needs /)).toHaveLength(1);

    // Tapping Download on it starts nothing and says why.
    const bigIndex = ['file-card-0', 'file-card-1'].findIndex(id => {
      try { return !!screen.getByTestId(`${id}-space-note`); } catch { return false; }
    });
    rtl.fireEvent.press(screen.getByTestId(`file-card-${bigIndex}-download`));
    await rtl.waitFor(() => expect(screen.getByText(/Not enough storage\. Needs 2\.9 GB, 1\.2 GB free/)).toBeTruthy());
    expect(boundary.download!.active()).toHaveLength(0);
    screen.unmount();
  }, 30000);
});
