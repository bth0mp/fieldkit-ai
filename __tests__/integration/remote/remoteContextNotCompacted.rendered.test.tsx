/**
 * Play review (LM Studio over the network): "constant compacting of conversations". When a remote server
 * says its context is full, the chat is compacted. The compaction was sized from the phone's own context
 * setting (4096 tokens) instead of the server model's, so a long chat on a 32K model lost its history.
 *
 * The real ChatScreen, the real discovery (LM Studio's /api/v1/models reports the model's context) and
 * the real send path. Only the network is faked: fetch for discovery, the streaming XHR for chat.
 */
import { setupChatScreen } from '../../harness/chatHarness';
import { installChatStreamServer, type ChatStreamServer } from '../../harness/chatStreamServer';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));
jest.setTimeout(60_000);

const ENDPOINT = 'http://192.168.1.20:1234';
const MODEL_ID = 'qwen3-8b';

function installDiscoveryFetch(contextLength: number): () => void {
  const original = global.fetch;
  const ok = (body: unknown): Response =>
    ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
  const notFound = (): Response =>
    ({ ok: false, status: 404, json: async () => ({}), text: async () => '' }) as unknown as Response;
  global.fetch = (async (input: RequestInfo | URL) => {
    const u = typeof input === 'string' ? input : input.toString();
    if (u.endsWith('/api/v1/models')) {
      return ok({ models: [{ key: MODEL_ID, max_context_length: contextLength, capabilities: { vision: false, trained_for_tool_use: false } }] });
    }
    if (u.endsWith('/v1/models')) return ok({ object: 'list', data: [{ id: MODEL_ID, object: 'model', owned_by: 'lmstudio' }] });
    return notFound();
  }) as typeof global.fetch;
  return () => { global.fetch = original; };
}

const sse = (text: string) => ({
  sse: [
    { choices: [{ delta: { role: 'assistant', content: text } }] },
    { choices: [{ delta: {}, finish_reason: 'stop' }] },
    '[DONE]',
  ],
});
const contextFull = { status: 400, body: 'context length exceeded' };

let server: ChatStreamServer | null = null;
afterEach(() => {
  server?.restore();
  server = null;
});

async function chatWithRemote(contextLength: number) {
  const h = await setupChatScreen({ engine: 'llama', platform: 'android' });
  const { useRemoteServerStore, useAppStore } = require('../../../src/stores');
  const { llmService } = require('../../../src/services/llm');
  const { setActiveRemoteTextModelImpl } = require('../../../src/services/remoteServerManagerUtils');
  await llmService.unloadModel();
  useAppStore.getState().setActiveModelId(null);
  const restoreFetch = installDiscoveryFetch(contextLength);
  try {
    const serverId = useRemoteServerStore.getState().addServer({
      name: 'LM Studio', endpoint: ENDPOINT, providerType: 'openai-compatible',
    });
    await useRemoteServerStore.getState().discoverModels(serverId);
    await setActiveRemoteTextModelImpl(serverId, MODEL_ID);
  } finally {
    restoreFetch();
  }
  server = installChatStreamServer();
  h.render();
  return h;
}

// About 3,500 tokens: past 80% of the phone's 4096, far inside a 32K model.
const LONG = 'The quarterly plan covers hiring, budget and the launch dates. '.repeat(220);

describe('a remote server that reports its context is full', () => {
  it('keeps a 3,500-token chat whole when the model has a 32K context', async () => {
    const h = await chatWithRemote(32768);
    server!.reply(sse('Noted.'), contextFull, sse('Here is the plan.'));
    await h.tapSend(LONG);
    await h.rtl.waitFor(() => expect(h.view!.queryByText('Noted.')).not.toBeNull(), { timeout: 8000 });
    await h.tapSend('Sum it up');
    await h.rtl.waitFor(() => expect(h.view!.queryByText('Here is the plan.')).not.toBeNull(), { timeout: 8000 });

    const retried = server!.requests[server!.requests.length - 1].body.messages.map((m: { content: unknown }) => JSON.stringify(m.content));
    expect(retried.some((c: string) => c.includes(LONG.trim()))).toBe(true);
  });

  it('still trims the chat when the server model really is small', async () => {
    const h = await chatWithRemote(4096);
    server!.reply(sse('Noted.'), contextFull, sse('Here is the plan.'));
    await h.tapSend(LONG);
    await h.rtl.waitFor(() => expect(h.view!.queryByText('Noted.')).not.toBeNull(), { timeout: 8000 });
    await h.tapSend('Sum it up');
    await h.rtl.waitFor(() => expect(h.view!.queryByText('Here is the plan.')).not.toBeNull(), { timeout: 8000 });

    const retried = server!.requests[server!.requests.length - 1].body.messages.map((m: { content: unknown }) => JSON.stringify(m.content));
    expect(retried.some((c: string) => c.includes(LONG.trim()))).toBe(false);
  });
});

describe('a document attached while a remote server answers', () => {
  /** Attach `doc` with the real attach gesture, send, and return what the server was sent. */
  async function attachAndSend(contextLength: number, doc: string): Promise<string> {
    const h = await chatWithRemote(contextLength);
    await (h.boundary.fs!.module.writeFile as (p: string, c: string) => Promise<void>)('/docs/notes.txt', doc);
    require('@react-native-documents/picker').pick.mockResolvedValue([{ uri: 'file:///docs/notes.txt', name: 'notes.txt', size: doc.length }]);
    server!.reply(sse('Got it.'));

    h.rtl.fireEvent.press(await h.rtl.waitFor(() => h.view!.getByTestId('attach-button')));
    h.rtl.fireEvent.press(await h.rtl.waitFor(() => h.view!.getByTestId('attach-document')));
    await h.rtl.waitFor(() => expect(h.view!.queryByText('notes.txt')).not.toBeNull(), { timeout: 4000 });
    await h.tapSend('Read this');
    await h.rtl.waitFor(() => expect(h.view!.queryByText('Got it.')).not.toBeNull(), { timeout: 8000 });
    return JSON.stringify(server!.requests[server!.requests.length - 1].body.messages);
  }

  it('goes to a 32K model whole, not cut to the phone context', async () => {
    // 12,000 characters: past the 8,192 the phone's 4096-token context allows, far inside half a 32K model's.
    const doc = 'Water filter notes. '.repeat(600);
    const sent = await attachAndSend(32768, doc);
    expect(sent.includes(doc.trim())).toBe(true);
    expect(sent.includes('[Content truncated due to length]')).toBe(false);
  });

  it('is still cut at 100,000 characters for a model with a million-token context', async () => {
    const doc = 'Water filter notes. '.repeat(6000); // 120,000 characters
    const sent = await attachAndSend(1_048_576, doc);
    expect(sent.includes('[Content truncated due to length]')).toBe(true);
    expect(sent.includes(doc.slice(0, 100_000))).toBe(true);
    expect(sent.includes(doc.slice(0, 100_001))).toBe(false);
  });
});
