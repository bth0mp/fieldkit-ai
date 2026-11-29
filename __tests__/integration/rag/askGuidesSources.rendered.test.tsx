/**
 * Ask the guides (rendered) — a reply in a project chat names the documents and pages the knowledge base gave it,
 * and says so when nothing in the project matched the question.
 *
 * Real stack: the real GuideLibraryScreen (download, "Assistant knows this"), ragService.indexDocument -> chunking by
 * page -> embedding -> real SQL, and the real ChatScreen send path with its project RAG injection. Device leaves
 * only: memfs behind react-native-fs, the native PDF extractor (a file's contents are its text layer, a form feed
 * ends a page), the system PDF viewer, the llama.rn context (keyword embedding vectors, so the scores are
 * controlled) and op-sqlite on node:sqlite.
 */
import { createHash } from 'crypto';
import { setupChatScreen } from '../../harness/chatHarness';
import { MIN_RELEVANCE } from '../../../src/services/rag/retrieval';
import { CATALOGUE_URL } from '../../../src/features/guideLibrary/catalogue';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: (effect: () => void | (() => void)) => require('react').useEffect(effect, [effect]),
  useIsFocused: () => true,
}));

// Two pages: the first is about water, the second about splints.
const BODY = 'water boiling kills germs\fsplint a broken arm';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const FIRST_AID = {
  id: 'test-first-aid', title: 'Test first aid', category: 'medical', publisher: 'Test publisher', year: 2020,
  licence: 'Public domain', licenceNote: 'US government work (17 U.S.C. 105).', url: 'https://guides.example.gov/test-first-aid.pdf',
  bytes: Buffer.byteLength(BODY), sha256: sha256(BODY), pages: 2, hasText: true,
};
const GUIDE_FILE = 'Test first aid (Test publisher).pdf';
// The line shows the guide without its file extension.
const GUIDE_NAME = GUIDE_FILE.replace(/\.pdf$/, '');
const CATALOGUE = JSON.stringify({ version: 1, updated: '2026-11-17', categories: [{ id: 'medical', name: 'First aid' }], guides: [FIRST_AID] });
const KEYWORDS = ['splint', 'boil'];
const keywordVector = (text: string) => [0.1, ...KEYWORDS.map(k => (text.toLowerCase().includes(k) ? 1 : 0))];
const openRoute = (params: Record<string, unknown>) => { require('../../harness/chatHarness').routeHolder.params = params; };
const MISS_GUIDES = 'No passage in the knowledge base matched this question. If the answer depends on it, say you could not find it in the guides.';
const MISS_DOCUMENTS = MISS_GUIDES.replace('guides.', 'documents.');
/** The cosine score the fake embedding gives a question against the best page of the guide. */
const cosine = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b));
const bestPageScore = (question: string) => Math.max(...BODY.split('').map(page => cosine(keywordVector(question), keywordVector(page))));
const llamaSearchCall = (query: string) => ({ id: 'c1', type: 'function', function: { name: 'search_knowledge_base', arguments: JSON.stringify({ query }) } }) as unknown as { name: string; arguments: Record<string, unknown> };
const REPLY = { text: 'Here is what I know.' };

type Opened = Awaited<ReturnType<typeof setupChatScreen>>;
type Json = string | { props?: Record<string, unknown>; children?: Json[] | null } | null;
/** The text a rendered node shows, nested text included. */
const shownText = (node: Json): string => (typeof node === 'string' ? node : (node?.children ?? []).map(shownText).join(''));
const findByTestId = (node: Json, id: string): Json => {
  if (node == null || typeof node === 'string') return null;
  if (node.props?.testID === id) return node;
  for (const child of node.children ?? []) { const hit = findByTestId(child, id); if (hit) return hit; }
  return null;
};
const sourcesLine = (h: Opened) => shownText(findByTestId(h.view!.toJSON() as Json, 'message-sources'));
const promptOf = (h: Opened) => JSON.stringify(h.boundary.llama!.calls.completion.at(-1));

async function boot() {
  return setupChatScreen({
    engine: 'llama', pdf: true, sqlite: true,
    beforeHome: async (boundary) => {
      boundary.fs!.seedAsset('models/all-MiniLM-L6-v2-Q8_0.gguf', 'GGUF');
      boundary.llama!.scriptEmbedding(keywordVector);
      boundary.fs!.seedDownload(CATALOGUE_URL, CATALOGUE);
    },
  });
}

/** Download the guide and switch "Assistant knows this" on, the way the user does, then open a chat in its project. */
async function chatWithTaughtGuide(h: Opened) {
  const { rtl, React, boundary } = h;
  const { GuideLibraryScreen } = require('../../../src/screens/GuideLibraryScreen');
  const { Switch } = require('react-native');
  const library = rtl.render(React.createElement(GuideLibraryScreen, {}));
  boundary.fs!.seedDownload(FIRST_AID.url, BODY);
  await rtl.waitFor(() => { expect(library.getByTestId(`guide-download-${FIRST_AID.id}`)).toBeTruthy(); }, { timeout: 4000 });
  rtl.fireEvent.press(library.getByTestId(`guide-download-${FIRST_AID.id}`));
  await rtl.waitFor(() => { expect(library.getByTestId(`guide-open-${FIRST_AID.id}`)).toBeTruthy(); }, { timeout: 4000 });
  const teach = () => library.UNSAFE_getAllByType(Switch).find((s: { props: { testID?: string } }) => s.props.testID === `guide-teach-${FIRST_AID.id}`)!;
  rtl.fireEvent(teach(), 'valueChange', true);
  await rtl.waitFor(() => { expect(teach().props.value).toBe(true); expect(teach().props.disabled).toBeFalsy(); }, { timeout: 6000 });
  library.unmount();
  openRoute({ projectId: 'library-medical' });
  h.render();
}

describe('Ask the guides: replies name their sources (rendered)', () => {
  it('names the guide and page under the reply, opens the guide on a tap and keeps the line after a restart', async () => {
    const h = await boot();
    await chatWithTaughtGuide(h);
    await h.send('How do I splint a broken arm?', REPLY);
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Here is what I know/)).not.toBeNull(); }, { timeout: 6000 });

    expect(bestPageScore('How do I splint a broken arm?')).toBeGreaterThanOrEqual(MIN_RELEVANCE);
    expect(promptOf(h)).toContain('(page 2)');
    expect(promptOf(h)).not.toContain('water boiling kills germs');
    await h.rtl.waitFor(() => { expect(h.view!.getByTestId('message-sources')).toBeTruthy(); });
    expect(sourcesLine(h)).toBe(`From: ${GUIDE_NAME}, p. 2`);

    // Tapping the guide's name opens it in the system viewer.
    h.rtl.fireEvent.press(h.view!.getByLabelText(`Open ${GUIDE_NAME}`));
    const { viewDocument } = require('@react-native-documents/viewer');
    await h.rtl.waitFor(() => {
      expect(viewDocument).toHaveBeenCalledWith({ uri: 'file:///docs/guide-library/test-first-aid.pdf', mimeType: 'application/pdf', grantPermissions: 'read' });
    });

    // The chat screen is opened again: the line is still there.
    const conversationId = h.conversationId;
    h.view!.unmount();
    openRoute({ conversationId });
    h.render();
    await h.rtl.waitFor(() => { expect(sourcesLine(h)).toBe(`From: ${GUIDE_NAME}, p. 2`); }, { timeout: 4000 });
  }, 60000);

  it('says nothing in the guides matched an unrelated question and sends no excerpt', async () => {
    const h = await boot();
    await chatWithTaughtGuide(h);
    await h.send('what is the capital of France', REPLY);
    await h.rtl.waitFor(() => { expect(h.view!.queryByText('Nothing in your guides matched this question.')).not.toBeNull(); }, { timeout: 6000 });

    // The question really scores under the floor with this fixture, so a floor set too low fails here.
    expect(bestPageScore('what is the capital of France')).toBeLessThan(MIN_RELEVANCE);
    expect(promptOf(h)).toContain(MISS_GUIDES);
    expect(promptOf(h)).not.toContain('splint a broken arm');
    expect(promptOf(h)).not.toContain('<knowledge_base>');
    expect(h.view!.queryByTestId('message-sources')).toBeNull();
  }, 60000);

  it('does not say nothing matched when the model then found the answer with its own search', async () => {
    const h = await boot();
    await chatWithTaughtGuide(h);
    await h.send('what is the capital of France', { text: '', toolCalls: [llamaSearchCall('splint a broken arm')] });
    await h.rtl.waitFor(() => { expect(h.useChatStore.getState().getConversationMessages(h.conversationId!).some((m: { role: string }) => m.role === 'tool')).toBe(true); }, { timeout: 8000 });
    h.boundary.llama!.scriptCompletion({ text: 'Splint it with a rolled magazine.' });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Splint it with a rolled magazine/)).not.toBeNull(); }, { timeout: 8000 });
    await h.settle();

    expect(h.view!.queryByText('Nothing in your guides matched this question.')).toBeNull();
    expect(h.view!.queryByTestId('message-no-source')).toBeNull();
  }, 60000);

  it('keeps the sources line on its own reply when the next message is already queued', async () => {
    const h = await boot();
    await chatWithTaughtGuide(h);
    h.boundary.llama!.scriptCompletion({ text: 'Splint it with a rolled magazine.', pauseAfter: 'magazine.' });
    await h.tapSend('How do I splint a broken arm?');
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Splint it with a rolled magazine/)).not.toBeNull(); }, { timeout: 8000 });
    await h.tapSend('and then?');
    await h.rtl.waitFor(() => { expect(h.view!.getByTestId('queue-indicator')).toBeTruthy(); }, { timeout: 4000 });
    h.boundary.llama!.scriptCompletion({ text: 'Check the fingers for colour.' });
    h.boundary.llama!.releaseStream();
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Check the fingers for colour/)).not.toBeNull(); }, { timeout: 10000 });
    await h.settle();

    const first = h.rtl.within(h.view!.getAllByTestId('assistant-message')[0]);
    expect(first.getByText(/Splint it with a rolled magazine/)).toBeTruthy();
    expect(first.getByTestId('message-sources')).toBeTruthy();
  }, 60000);

  it('says documents, not guides, in a project that is not a guide library', async () => {
    const h = await boot();
    const { useProjectStore } = require('../../../src/stores');
    const { ragService } = require('../../../src/services/rag');
    const project = useProjectStore.getState().createProject({ name: 'Notes', description: '', systemPrompt: '', icon: '#84CC16' });
    await (h.boundary.fs!.module.writeFile as (p: string, c: string) => Promise<void>)('/docs/notes.txt', 'splint a broken arm with a rolled magazine');
    await ragService.indexDocument({ projectId: project.id, filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: 44 });
    openRoute({ projectId: project.id });
    h.render();
    await h.send('what is the capital of France', REPLY);
    await h.rtl.waitFor(() => { expect(h.view!.queryByText('Nothing in your documents matched this question.')).not.toBeNull(); }, { timeout: 6000 });

    expect(promptOf(h)).toContain(MISS_DOCUMENTS);
  }, 60000);

  it('opens a cited document of your own in the document preview, not the PDF viewer', async () => {
    const h = await boot();
    const { useProjectStore } = require('../../../src/stores');
    const { ragService } = require('../../../src/services/rag');
    const NOTES = 'splint a broken arm with a rolled magazine';
    const project = useProjectStore.getState().createProject({ name: 'Notes', description: '', systemPrompt: '', icon: '#84CC16' });
    await (h.boundary.fs!.module.writeFile as (p: string, c: string) => Promise<void>)('/docs/notes.txt', NOTES);
    await ragService.indexDocument({ projectId: project.id, filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: NOTES.length });
    openRoute({ projectId: project.id });
    h.render();
    await h.send('How do I splint a broken arm?', REPLY);
    await h.rtl.waitFor(() => { expect(sourcesLine(h)).toBe('From: notes.txt'); }, { timeout: 6000 });

    h.rtl.fireEvent.press(h.view!.getByLabelText('Open notes.txt'));
    await h.rtl.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('DocumentPreview', { filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: NOTES.length });
    });
    expect(require('@react-native-documents/viewer').viewDocument).not.toHaveBeenCalled();
  }, 60000);

  it('marks nothing while the documents have no embeddings yet', async () => {
    const h = await boot();
    const { useProjectStore } = require('../../../src/stores');
    const { ragDatabase } = require('../../../src/services/rag/database');
    const project = useProjectStore.getState().createProject({ name: 'Notes', description: '', systemPrompt: '', icon: '#84CC16' });
    await require('../../../src/services/rag').ragService.ensureReady();
    const docId = ragDatabase.insertDocument({ projectId: project.id, name: 'notes.txt', path: '/docs/notes.txt', size: 10 });
    ragDatabase.insertChunks(docId, [{ content: 'splint a broken arm', position: 0 }]);
    openRoute({ projectId: project.id });
    h.render();
    await h.send('what is the capital of France', REPLY);
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Here is what I know/)).not.toBeNull(); }, { timeout: 6000 });
    await h.settle();

    expect(promptOf(h)).not.toContain('No passage in the knowledge base matched');
    expect(h.view!.queryByText(/matched this question/)).toBeNull();
    // The unscored first chunks are not sent, and nothing is cited as a source.
    expect(promptOf(h)).not.toContain('splint a broken arm');
    expect(promptOf(h)).not.toContain('<knowledge_base>');
    expect(h.view!.queryByTestId('message-sources')).toBeNull();
  }, 60000);
});
