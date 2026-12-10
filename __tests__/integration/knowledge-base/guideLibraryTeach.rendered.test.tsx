/**
 * Guide library teaching (rendered) — the user switches "Assistant knows this" on for a downloaded guide, the
 * guide is indexed into the knowledge base of its category's library project, and a chat there cites it like
 * the bundled guides. Switching it off (or removing the guide) takes it out of the knowledge base again.
 *
 * Real stack: the real GuideLibraryScreen, guide library service and store, ragService.indexDocument →
 * documentService → chunking → embedding → real SQL, the project store and the real ChatScreen send path.
 * Device leaves only: memfs behind react-native-fs (downloadFile serves what each test seeds), the native PDF
 * extractor (a file's contents are its text layer), the llama.rn context (keyword embedding vectors) and
 * op-sqlite on node:sqlite.
 */
import { createHash } from 'crypto';
import { readdirSync } from 'fs';
import { join } from 'path';
import { setupChatScreen } from '../../harness/chatHarness';
import { CATALOGUE_URL } from '../../../src/features/guideLibrary/catalogue';
import { SLOW_SEARCH_TAUGHT_GUIDES } from '../../../src/features/guideLibrary/guideLibraryService';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  // The screen is focused while it is mounted: a focus effect runs on mount, like the first focus.
  useFocusEffect: (effect: () => void | (() => void)) => require('react').useEffect(effect, [effect]),
  useIsFocused: () => true,
}));

const BOWLINE = 'To tie a bowline, form a small overhand loop in the standing part, pass the running end up through the loop, around behind the standing part and back down through the loop.';
const WATER_TEXT = 'Boil water for one minute to kill germs before drinking it.';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const guide = (id: string, title: string, body: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'fieldcraft', publisher: 'Test publisher', year: 2020, licence: 'Public domain',
  licenceNote: 'US government work (17 U.S.C. 105).', url: `https://guides.example.gov/${id}.pdf`,
  bytes: Buffer.byteLength(body), sha256: sha256(body), pages: 12, hasText: true, ...extra,
});
const KNOTS = guide('test-knots', 'Test knots', BOWLINE);
// A positive size that holds no text the knowledge base can index.
const BLANK_BODY = ' \n \n ';
const BLANK = guide('test-blank', 'Test blank', BLANK_BODY);
const SCANNED = guide('test-scanned', 'Test scanned', 'scanned pages', { hasText: false });
const catalogueOf = (guides: unknown[]) => JSON.stringify({
  version: 1, updated: '2026-11-17', categories: [{ id: 'fieldcraft', name: 'Fieldcraft and knots' }], guides,
});
const KEYWORDS = ['bowline', 'boil'];
const keywordVector = (text: string) => [0.1, ...KEYWORDS.map(k => (text.toLowerCase().includes(k) ? 1 : 0))];
const openRoute = (params: Record<string, unknown>) => { require('../../harness/chatHarness').routeHolder.params = params; };
const asyncStorage = () => {
  const m = require('@react-native-async-storage/async-storage');
  return m.default ?? m;
};
const rag = () => require('../../../src/services/rag').ragService;
const fieldcraftProject = () => require('../../../src/features/library/libraryProjects').ensureCategoryProject('fieldcraft');
const docsInFieldcraft = async (): Promise<{ id: number; name: string; path: string }[]> => rag().getDocumentsByProject('library-fieldcraft');

type Opened = Awaited<ReturnType<typeof setupChatScreen>>;
type Fs = NonNullable<Opened['boundary']['fs']>;
type View = ReturnType<Opened['rtl']['render']>;
const downloadsOf = (fs: Fs, url: string) =>
  (fs.module.downloadFile as jest.Mock).mock.calls.filter(([opts]) => opts.fromUrl === url).length;
const exists = (fs: Fs, path: string) => (fs.module.exists as (p: string) => Promise<boolean>)(path);

/**
 * Boot the app with the embedding model shipped, let `seed` set up the device, then open the Guide library.
 * The seed lands before Home first mounts: Home's Your library card starts the guide library at launch, and
 * that reads the saved records once, as the app does after a restart.
 */
async function openLibrary(guides: unknown[], seed: (fs: Fs, dir: string) => void | Promise<void> = () => {}) {
  const h = await setupChatScreen({
    engine: 'llama', pdf: true, sqlite: true,
    beforeHome: async (boundary) => {
      const fs = boundary.fs!;
      fs.seedAsset('models/all-MiniLM-L6-v2-Q8_0.gguf', 'GGUF');
      boundary.llama!.scriptEmbedding(keywordVector);
      const { GUIDE_LIBRARY_DIR } = require('../../../src/features/guideLibrary/guideLibraryService');
      fs.seedDownload(CATALOGUE_URL, catalogueOf(guides));
      await seed(fs, GUIDE_LIBRARY_DIR);
    },
  });
  const { GUIDE_LIBRARY_DIR } = require('../../../src/features/guideLibrary/guideLibraryService');
  const view = await mountLibrary(h);
  return { ...h, fs: h.boundary.fs!, view, dir: GUIDE_LIBRARY_DIR as string };
}

async function mountLibrary(h: Opened): Promise<View> {
  const before = downloadsOf(h.boundary.fs!, CATALOGUE_URL);
  const { GuideLibraryScreen } = require('../../../src/screens/GuideLibraryScreen');
  const view = h.rtl.render(h.React.createElement(GuideLibraryScreen, {}));
  await h.rtl.waitFor(() => {
    // The first open fetches the catalogue; opening again within a day does not.
    expect(downloadsOf(h.boundary.fs!, CATALOGUE_URL)).toBe(Math.max(before, 1));
    expect(view.getByTestId('guide-library-refresh')).not.toBeBusy();
  }, { timeout: 4000 });
  return view;
}

async function downloadGuide(h: Opened, view: View, entry: { id: string; url: string }, body: string) {
  h.boundary.fs!.seedDownload(entry.url, body);
  h.rtl.fireEvent.press(view.getByTestId(`guide-download-${entry.id}`));
  await h.rtl.waitFor(() => { expect(view.getByTestId(`guide-open-${entry.id}`)).toBeTruthy(); }, { timeout: 4000 });
}

/** The row's Switch as the screen renders it (its value and disabled props are what the user sees). */
const switchOf = (view: View, id: string) => {
  const { Switch } = require('react-native');
  const found = view.UNSAFE_getAllByType(Switch).find(s => s.props.testID === `guide-teach-${id}`);
  if (!found) throw new Error(`no teach switch for ${id}`);
  return found;
};

async function setTaught(h: Opened, view: View, id: string, on: boolean) {
  h.rtl.fireEvent(switchOf(view, id), 'valueChange', on);
  await h.rtl.waitFor(() => {
    expect(switchOf(view, id).props.value).toBe(on);
    expect(switchOf(view, id).props.disabled).toBeFalsy();
  }, { timeout: 6000 });
}

/** A guide downloaded in an earlier run: its checked file and the saved record of it. */
async function seedDownloaded(fs: Fs, dir: string, entries: { id: string }[], bodyOf: (id: string) => string) {
  for (const e of entries) await (fs.module.writeFile as (p: string, c: string) => Promise<void>)(`${dir}/${e.id}.pdf`, bodyOf(e.id));
  await asyncStorage().setItem('@fieldkit/guide_library', JSON.stringify({ downloaded: Object.fromEntries(entries.map(e => [e.id, e])) }));
}

const NOTE = 'The assistant searches every guide it has learned. More guides make answers slower.';

/** Tap a guide's Remove button, then answer the confirmation sheet. Returns the sheet's message. */
async function removeGuide(h: Opened, view: View, id: string, answer: 'Remove' | 'Cancel' = 'Remove'): Promise<string> {
  h.rtl.fireEvent.press(view.getByTestId(`guide-remove-${id}`));
  await h.rtl.waitFor(() => { expect(view.getByText('Remove guide?')).toBeTruthy(); });
  const message = String(view.getByText(/will be deleted from your phone\./).props.children);
  // The sheet is drawn after the list, so its button is the last one with this text (the row's Remove is first).
  const buttons = view.getAllByText(answer);
  h.rtl.fireEvent.press(buttons[buttons.length - 1]);
  return message;
}

describe('Guide library teaching (rendered)', () => {
  it('a taught guide answers in a Fieldcraft chat', async () => {
    const h = await openLibrary([KNOTS]);
    const { rtl, view, boundary } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    expect(view.getByText('Assistant knows this')).toBeTruthy();
    expect(switchOf(view, 'test-knots').props.value).toBe(false);

    await setTaught(h, view, 'test-knots', true);
    expect(view.getByText('1 guide · 1 downloaded · 1 taught')).toBeTruthy();
    view.unmount();
    // It went into its category's project and no other.
    const { useProjectStore } = require('../../../src/stores/projectStore');
    expect(useProjectStore.getState().projects.map((p: { id: string }) => p.id).filter((id: string) => id.startsWith('library-'))).toEqual(['library-fieldcraft']);

    openRoute({ projectId: 'library-fieldcraft' });
    h.render();
    await h.send('How do I tie a bowline?', { text: 'Form a small loop, pass the end up through it, around the standing part and back down.' });
    await rtl.waitFor(() => { expect(h.view!.queryByText(/around the standing part and back down/)).not.toBeNull(); }, { timeout: 6000 });
    const sent = JSON.stringify(boundary.llama!.calls.completion.at(-1));
    expect(sent).toContain('[Source: Test knots (Test publisher).pdf (page 1)]');
    expect(sent).toContain('pass the running end up through the loop');
  }, 40000);

  it('a taught guide the catalogue drops still answers in a Fieldcraft chat and can be switched off', async () => {
    const OTHER = guide('test-other', 'Test other', WATER_TEXT);
    const h = await openLibrary([KNOTS, OTHER]);
    const { rtl, view, fs, dir, boundary } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);

    fs.seedDownload(CATALOGUE_URL, catalogueOf([OTHER]));
    rtl.fireEvent.press(view.getByTestId('guide-library-refresh'));
    await rtl.waitFor(() => {
      expect(downloadsOf(fs, CATALOGUE_URL)).toBe(2);
      expect(view.getByText('No longer listed')).toBeTruthy();
    }, { timeout: 4000 });
    expect(switchOf(view, 'test-knots').props.value).toBe(true);
    expect(view.getByText('2 guides · 1 downloaded · 1 taught')).toBeTruthy();
    view.unmount();

    openRoute({ projectId: 'library-fieldcraft' });
    h.render();
    await h.send('How do I tie a bowline?', { text: 'Form a small loop, pass the end up through it, around the standing part and back down.' });
    await rtl.waitFor(() => { expect(h.view!.queryByText(/around the standing part and back down/)).not.toBeNull(); }, { timeout: 6000 });
    const sent = JSON.stringify(boundary.llama!.calls.completion.at(-1));
    expect(sent).toContain('[Source: Test knots (Test publisher).pdf (page 1)]');
    h.view!.unmount();

    const again = await mountLibrary(h);
    await rtl.waitFor(() => { expect(switchOf(again, 'test-knots').props.value).toBe(true); }, { timeout: 4000 });
    rtl.fireEvent(switchOf(again, 'test-knots'), 'valueChange', false);
    // Once off, a guide the catalogue no longer lists cannot be taught again, so the switch goes.
    await rtl.waitFor(() => { expect(again.queryByTestId('guide-teach-test-knots')).not.toBeOnTheScreen(); }, { timeout: 6000 });
    expect(await docsInFieldcraft()).toEqual([]);
    expect(again.getByText('No longer listed')).toBeTruthy();
    expect(again.getByTestId('guide-open-test-knots')).toBeTruthy();
    expect(await exists(fs, `${dir}/test-knots.pdf`)).toBe(true);
  }, 60000);

  it('switching it off removes the guide from the knowledge base and keeps the file', async () => {
    const h = await openLibrary([KNOTS]);
    const { view, fs, dir } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);
    expect((await docsInFieldcraft()).map(d => d.name)).toEqual(['Test knots (Test publisher).pdf']);

    await setTaught(h, view, 'test-knots', false);
    expect(await docsInFieldcraft()).toEqual([]);
    expect(await exists(fs, `${dir}/test-knots.pdf`)).toBe(true);
    expect(view.getByTestId('guide-open-test-knots')).toBeTruthy();
    expect(view.getByText('1 guide · 1 downloaded · 0 taught')).toBeTruthy();
  }, 40000);

  it('removing a taught guide takes it out of the knowledge base and deletes the file', async () => {
    const h = await openLibrary([KNOTS]);
    const { rtl, view, fs, dir } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);

    const message = await removeGuide(h, view, 'test-knots');
    expect(message).toBe('"Test knots" will be deleted from your phone. The assistant will stop using it.');
    await rtl.waitFor(() => { expect(view.getByTestId('guide-download-test-knots')).toBeTruthy(); }, { timeout: 4000 });
    expect(await docsInFieldcraft()).toEqual([]);
    expect(await exists(fs, `${dir}/test-knots.pdf`)).toBe(false);
  }, 40000);

  it('a guide marked scanned cannot be taught', async () => {
    const h = await openLibrary([SCANNED, KNOTS]);
    const { view } = h;
    // Said before downloading, and only for the guide marked read only.
    expect(view.getAllByText("Read only. The assistant can't learn this guide.")).toHaveLength(1);
    await downloadGuide(h, view, SCANNED, 'scanned pages');
    expect(view.getAllByText("Read only. The assistant can't learn this guide.")).toHaveLength(1);
    expect(view.queryByTestId('guide-teach-test-scanned')).toBeNull();
    expect(view.queryByText('Assistant knows this')).toBeNull();
  }, 40000);

  it('a guide the phone cannot read shows why and stays downloaded', async () => {
    const h = await openLibrary([BLANK]);
    const { rtl, view, fs, dir } = h;
    await downloadGuide(h, view, BLANK, BLANK_BODY);

    rtl.fireEvent(switchOf(view, 'test-blank'), 'valueChange', true);
    // The knowledge base's own words for a file with no text it can index.
    await rtl.waitFor(() => { expect(view.getByText('Document produced no indexable content')).toBeTruthy(); }, { timeout: 6000 });
    expect(switchOf(view, 'test-blank').props.value).toBe(false);
    expect(view.getByTestId('guide-open-test-blank')).toBeTruthy();
    expect(await exists(fs, `${dir}/test-blank.pdf`)).toBe(true);
    expect(await docsInFieldcraft()).toEqual([]);
  }, 40000);

  it('a teach that fails inside the app shows the fixed message, not the internal error', async () => {
    const h = await openLibrary([KNOTS]);
    const { rtl, view, boundary } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    boundary.llama!.scriptEmbedding(() => { throw new Error('Embedding failed (native error) at ggml_compute'); });

    rtl.fireEvent(switchOf(view, 'test-knots'), 'valueChange', true);
    await rtl.waitFor(() => { expect(view.getByText("Couldn't teach this guide to the assistant. Try again.")).toBeTruthy(); }, { timeout: 6000 });
    expect(view.queryByText(/native error|ggml/)).toBeNull();
    expect(switchOf(view, 'test-knots').props.value).toBe(false);
    expect(await docsInFieldcraft()).toEqual([]);
  }, 40000);

  it('a guide whose name is taken by another document in its project is not counted as taught', async () => {
    const h = await openLibrary([KNOTS], async fs => {
      // The user added their own file under the same name to the Fieldcraft knowledge base.
      const other = `${fs.DocumentDirectoryPath}/picked/knots.pdf`;
      await (fs.module.writeFile as (p: string, c: string) => Promise<void>)(other, 'My own notes on the bowline.');
      await fieldcraftProject(); // the project exists wherever its documents do
      await rag().indexDocument({ projectId: 'library-fieldcraft', filePath: other, fileName: 'Test knots (Test publisher).pdf', fileSize: 28, bundled: true });
    });
    const { rtl, view } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);

    rtl.fireEvent(switchOf(view, 'test-knots'), 'valueChange', true);
    await rtl.waitFor(() => { expect(view.getByText("A document with this name is already in this guide's project. Remove it there first.")).toBeTruthy(); }, { timeout: 6000 });
    expect(switchOf(view, 'test-knots').props.value).toBe(false);
    expect(view.getByText('1 guide · 1 downloaded · 0 taught')).toBeTruthy();
  }, 40000);

  it('removing a guide while it is being switched off leaves it removed', async () => {
    const h = await openLibrary([KNOTS]);
    const { rtl, view, fs, dir } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);

    // The user asks to remove it, then switches it off while the question is up, then confirms.
    rtl.fireEvent.press(view.getByTestId('guide-remove-test-knots'));
    await rtl.waitFor(() => { expect(view.getByText('Remove guide?')).toBeTruthy(); });
    await rtl.act(async () => {
      rtl.fireEvent(switchOf(view, 'test-knots'), 'valueChange', false);
      const buttons = view.getAllByText('Remove');
      rtl.fireEvent.press(buttons[buttons.length - 1]);
    });
    await rtl.waitFor(() => { expect(view.getByTestId('guide-download-test-knots')).toBeTruthy(); }, { timeout: 4000 });
    // Let anything still running finish: the row must not come back as downloaded with no file.
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(view.getByTestId('guide-download-test-knots')).toBeTruthy();
    expect(view.queryByTestId('guide-open-test-knots')).toBeNull();
    expect(view.getByText('1 guide · 0 downloaded · 0 taught')).toBeTruthy();
    expect(await exists(fs, `${dir}/test-knots.pdf`)).toBe(false);
    expect(await docsInFieldcraft()).toEqual([]);
  }, 40000);

  it('a guide switched on while another is being taught waits its turn, even when the first fails', async () => {
    const h = await openLibrary([BLANK, KNOTS]);
    const { rtl, view } = h;
    await downloadGuide(h, view, BLANK, BLANK_BODY);
    await downloadGuide(h, view, KNOTS, BOWLINE);

    rtl.act(() => {
      rtl.fireEvent(switchOf(view, 'test-blank'), 'valueChange', true);
      rtl.fireEvent(switchOf(view, 'test-knots'), 'valueChange', true);
    });
    // The second waits until the first's turn ends.
    expect(view.queryByTestId('guide-teach-test-knots')).toBeNull();
    expect(view.getByTestId('guide-teaching-test-knots')).toBeTruthy();
    await rtl.waitFor(() => {
      expect(view.getByText('Document produced no indexable content')).toBeTruthy();
      expect(view.queryByTestId('guide-teaching-test-knots')).toBeNull();
    }, { timeout: 6000 });
    expect(switchOf(view, 'test-blank').props.value).toBe(false);
    expect(switchOf(view, 'test-knots').props.value).toBe(true);
    expect((await docsInFieldcraft()).map(d => d.name)).toEqual(['Test knots (Test publisher).pdf']);
  }, 40000);

  it('while guides are taught, the row says which one is being learned and which is waiting', async () => {
    const OTHER = guide('test-other', 'Test other', WATER_TEXT);
    const h = await openLibrary([KNOTS, OTHER]);
    const { rtl, view, boundary } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await downloadGuide(h, view, OTHER, WATER_TEXT);
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    boundary.llama!.scriptEmbedding(async text => { await held; return keywordVector(text); });

    rtl.fireEvent(switchOf(view, 'test-knots'), 'valueChange', true);
    rtl.fireEvent(switchOf(view, 'test-other'), 'valueChange', true);
    await rtl.waitFor(() => {
      expect(view.getByText('Learning this guide…')).toBeTruthy();
      expect(view.getByText('Waiting to learn')).toBeTruthy();
    }, { timeout: 6000 });
    expect(rtl.within(view.getByTestId('guide-teaching-test-knots')).getByText('Learning this guide…')).toBeTruthy();
    expect(rtl.within(view.getByTestId('guide-teaching-test-other')).getByText('Waiting to learn')).toBeTruthy();
    expect(view.queryByTestId('guide-teach-test-knots')).toBeNull();

    await rtl.act(async () => { release(); });
    await rtl.waitFor(() => {
      expect(switchOf(view, 'test-knots').props.value).toBe(true);
      expect(switchOf(view, 'test-other').props.value).toBe(true);
    }, { timeout: 6000 });
    expect(view.queryByText('Learning this guide…')).toBeNull();
    expect(view.queryByText('Waiting to learn')).toBeNull();
  }, 40000);

  it('a guide whose knowledge-base document has no embeddings shows as not taught, and the document goes', async () => {
    const h = await openLibrary([KNOTS], async (fs, dir) => {
      await seedDownloaded(fs, dir, [KNOTS], () => BOWLINE);
      // An earlier run was killed while embedding: the document and its chunks were written, no embeddings.
      await rag().ensureReady();
      const { ragDatabase } = require('../../../src/services/rag/database');
      await fieldcraftProject(); // the project exists wherever its documents do
      const docId = ragDatabase.insertDocument({ projectId: 'library-fieldcraft', name: 'Test knots (Test publisher).pdf', path: `${dir}/test-knots.pdf`, size: KNOTS.bytes });
      ragDatabase.insertChunks(docId, [{ content: BOWLINE, position: 0 }]);
    });
    const { rtl, view } = h;
    await rtl.waitFor(() => { expect(view.getByText('1 guide · 1 downloaded · 0 taught')).toBeTruthy(); }, { timeout: 4000 });
    expect(switchOf(view, 'test-knots').props.value).toBe(false);
    await rtl.waitFor(async () => { expect(await docsInFieldcraft()).toEqual([]); }, { timeout: 4000 });

    // It can be taught again.
    await setTaught(h, view, 'test-knots', true);
    expect((await docsInFieldcraft()).map(d => d.name)).toEqual(['Test knots (Test publisher).pdf']);
  }, 40000);

  it('at launch a saved guide that only fails a newer text rule is kept, and a corrupt one goes with its document', async () => {
    // Downloaded under an older app whose rules allowed a non-breaking space; the catalogue has since dropped it.
    const ODD = guide('test-odd', 'Test odd title', BOWLINE);
    const BROKEN = guide('test-broken', 'Test broken', WATER_TEXT);
    const h = await openLibrary([BROKEN], async (fs, dir) => {
      await seedDownloaded(fs, dir, [ODD, BROKEN], id => (id === 'test-odd' ? BOWLINE : WATER_TEXT));
      await fieldcraftProject(); // the project exists wherever its documents do
      await rag().indexDocument({ projectId: 'library-fieldcraft', filePath: `${dir}/test-broken.pdf`, fileName: 'Test broken (Test publisher).pdf', fileSize: BROKEN.bytes, bundled: true });
      // The broken record lost its title.
      const { title: _title, ...untitled } = BROKEN;
      await asyncStorage().setItem('@fieldkit/guide_library', JSON.stringify({ downloaded: { 'test-odd': ODD, 'test-broken': untitled } }));
    });
    const { rtl, view, fs, dir } = h;

    await rtl.waitFor(async () => { expect(await docsInFieldcraft()).toEqual([]); }, { timeout: 4000 });
    expect(view.getByText('Test odd title')).toBeTruthy();
    expect(view.getByTestId('guide-open-test-odd')).toBeTruthy();
    expect(await exists(fs, `${dir}/test-odd.pdf`)).toBe(true);
    expect(view.getByTestId('guide-download-test-broken')).toBeTruthy();
    expect(await exists(fs, `${dir}/test-broken.pdf`)).toBe(false);
    const saved = JSON.parse(await asyncStorage().getItem('@fieldkit/guide_library'));
    expect(Object.keys(saved.downloaded)).toEqual(['test-odd']);
  }, 40000);

  it('a guide deleted from the knowledge base shows as downloaded again', async () => {
    const h = await openLibrary([KNOTS]);
    const { view } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);
    view.unmount();

    // Elsewhere in the app, the user deletes the document from the Fieldcraft knowledge base.
    const [doc] = await docsInFieldcraft();
    await rag().deleteDocument(doc.id);

    const again = await mountLibrary(h);
    await h.rtl.waitFor(() => { expect(switchOf(again, 'test-knots').props.value).toBe(false); }, { timeout: 4000 });
    expect(again.getByTestId('guide-open-test-knots')).toBeTruthy();
    expect(again.getByText('1 guide · 1 downloaded · 0 taught')).toBeTruthy();
  }, 40000);

  it('teaching recreates the Fieldcraft project if it was deleted', async () => {
    const h = await openLibrary([KNOTS], async () => {
      // An earlier launch seeded the survival manual into the Fieldcraft project, which the user then deleted.
      await asyncStorage().setItem('@fieldkit/field_guides_seeded', JSON.stringify({ done: ['atp-3-50-21-survival.pdf'] }));
    });
    const { view, boundary } = h;
    const { useProjectStore } = require('../../../src/stores/projectStore');
    expect(useProjectStore.getState().getProject('library-fieldcraft')).toBeUndefined();

    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);
    const project = useProjectStore.getState().getProject('library-fieldcraft');
    expect(project?.name).toBe('Fieldcraft and knots');

    // The next launch's seed does not put back the bundled guide the user had removed.
    boundary.fs!.seedAsset('guides/atp-3-50-21-survival.pdf', 'A survival manual.');
    const { seedFieldGuides } = require('../../../src/features/fieldGuides/fieldGuides');
    await seedFieldGuides();
    expect((await docsInFieldcraft()).map(d => d.name)).toEqual(['Test knots (Test publisher).pdf']);
  }, 40000);

  it('teaching before the first-launch seed leaves the bundled guides for the seed to add', async () => {
    // A launch whose seed never ran (nothing saved).
    const h = await openLibrary([KNOTS]);
    const { view, boundary } = h;
    await downloadGuide(h, view, KNOTS, BOWLINE);
    await setTaught(h, view, 'test-knots', true);
    const { useProjectStore } = require('../../../src/stores/projectStore');
    expect(useProjectStore.getState().projects.filter((p: { id: string }) => p.id === 'library-fieldcraft')).toHaveLength(1);

    // The next launch's seed adds the survival manual to the project the teach created, and no second project.
    const shipped = readdirSync(join(__dirname, '../../../android/app/src/main/assets/guides'));
    for (const file of shipped) boundary.fs!.seedAsset(`guides/${file}`, `Shipped guide ${file}.`);
    const { seedFieldGuides } = require('../../../src/features/fieldGuides/fieldGuides');
    await seedFieldGuides();
    const names = (await docsInFieldcraft()).map(d => d.name);
    expect(names.sort()).toEqual(['Survival (US Army ATP 3-50.21).pdf', 'Test knots (Test publisher).pdf']);
    expect(useProjectStore.getState().projects.filter((p: { id: string }) => p.id === 'library-fieldcraft')).toHaveLength(1);
  }, 40000);

  it('the slow-search note appears at the threshold', async () => {
    const many = Array.from({ length: SLOW_SEARCH_TAUGHT_GUIDES }, (_, i) => guide(`test-g${i}`, `Test guide ${i}`, `${WATER_TEXT} ${i}`));
    const bodyOf = (id: string) => `${WATER_TEXT} ${id.slice('test-g'.length)}`;
    const h = await openLibrary(many, async (fs, dir) => {
      await seedDownloaded(fs, dir, many, bodyOf);
      // All but one were taught in an earlier run.
      for (const g of many.slice(1)) {
        await fieldcraftProject(); // the project exists wherever its documents do
        await rag().indexDocument({ projectId: 'library-fieldcraft', filePath: `${dir}/${g.id}.pdf`, fileName: `${g.title} (${g.publisher}).pdf`, fileSize: g.bytes, bundled: true });
      }
    });
    const { view } = h;
    const below = SLOW_SEARCH_TAUGHT_GUIDES - 1;
    await h.rtl.waitFor(() => { expect(view.getByText(`${many.length} guides · ${many.length} downloaded · ${below} taught`)).toBeTruthy(); }, { timeout: 4000 });
    expect(view.queryByText(NOTE)).toBeNull();

    await setTaught(h, view, 'test-g0', true);
    expect(view.getByText(NOTE)).toBeTruthy();
    // The note explains; it does not stop the user teaching or un-teaching.
    expect(switchOf(view, 'test-g1').props.disabled).toBeFalsy();
  }, 60000);
});
