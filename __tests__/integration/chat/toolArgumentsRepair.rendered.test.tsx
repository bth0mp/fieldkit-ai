/**
 * Tool arguments in a chat: a call whose arguments are not valid JSON is sent back once with a note, and the
 * model's second try runs; the same call made twice runs once. The person sees the answer, never an error.
 *
 * Real ChatScreen, tool loop and converter; only the native llama leaf is faked (and, for the remote case,
 * the network).
 */
import { setupChatScreen } from '../../harness/chatHarness';
import { installChatStreamServer, type ChatStreamServer } from '../../harness/chatStreamServer';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.setTimeout(60_000);

type Harness = Awaited<ReturnType<typeof setupChatScreen>>;

// llama.rn's own tool-call shape, cast to the fake's looser type.
const llamaCall = (args: string) => ({ id: 'c1', type: 'function', function: { name: 'convert_units', arguments: args } }) as unknown as { name: string; arguments: Record<string, unknown> };
const GOOD = '{"value":26.2,"from":"miles","to":"km"}';
const REPAIR_NOTE = 'Arguments for convert_units were not valid JSON. Call convert_units again with valid JSON arguments.';
const REPEAT_NOTE = 'You already called convert_units with these arguments. Answer now with what you have.';

const toolMessages = (): string[] => {
  const { useChatStore } = require('../../../src/stores');
  const s = useChatStore.getState();
  const conv = s.conversations.find((c: { id: string }) => c.id === s.activeConversationId);
  return (conv?.messages ?? []).filter((m: { role: string }) => m.role === 'tool').map((m: { content: string }) => m.content);
};

/** Script the next model turn once the loop has put `count` tool results in the chat (the model is not asked again before that). */
async function scriptAfterToolResults(h: Harness, count: number, turn: Parameters<NonNullable<Harness['boundary']['llama']>['scriptCompletion']>[0]) {
  await h.rtl.waitFor(() => { expect(toolMessages().length).toBeGreaterThanOrEqual(count); }, { timeout: 8000 });
  h.boundary.llama!.scriptCompletion(turn);
}

describe('tool arguments in a chat (on-device model)', () => {
  it('sends bad arguments back once, runs the second try, and shows the answer', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.enableToolViaUI('convert_units');
    h.render();

    await h.send('how far is a marathon in km', { text: '', toolCalls: [llamaCall('{bad')] });
    await scriptAfterToolResults(h, 1, { text: '', toolCalls: [llamaCall(GOOD)] });
    await scriptAfterToolResults(h, 2, { text: 'A marathon is about 42.2 km.' });

    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/A marathon is about 42\.2 km\./)).not.toBeNull(); }, { timeout: 8000 });
    expect(toolMessages()[0]).toBe(REPAIR_NOTE);
    expect(toolMessages()[1]).toMatch(/26\.2 mi = 42\.1648 km/);
    expect(h.view!.queryByText(/Generation Error/i)).toBeNull();
  });

  it('runs a tool that takes no arguments when the model sends null', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.enableToolViaUI('get_current_datetime');
    h.render();

    const nullCall = { id: 'c1', type: 'function', function: { name: 'get_current_datetime', arguments: 'null' } } as unknown as { name: string; arguments: Record<string, unknown> };
    await h.send('what time is it', { text: '', toolCalls: [nullCall] });
    await scriptAfterToolResults(h, 1, { text: 'It is late afternoon.' });

    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/It is late afternoon\./)).not.toBeNull(); }, { timeout: 8000 });
    expect(toolMessages()[0]).toMatch(/Current date and time/i);
    expect(toolMessages()[0]).not.toMatch(/not valid JSON/);
  });

  it('runs the same call once when the model repeats it, then lets the model answer', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.enableToolViaUI('convert_units');
    h.render();

    await h.send('how far is a marathon in km', { text: '', toolCalls: [llamaCall(GOOD)] });
    await scriptAfterToolResults(h, 1, { text: '', toolCalls: [llamaCall(GOOD)] });
    await scriptAfterToolResults(h, 2, { text: 'A marathon is about 42.2 km.' });

    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/A marathon is about 42\.2 km\./)).not.toBeNull(); }, { timeout: 8000 });
    await h.rtl.waitFor(() => { expect(toolMessages()).toHaveLength(2); });
    const results = toolMessages();
    expect(results.filter(r => /26\.2 mi = 42\.1648 km/.test(r))).toHaveLength(1);
    expect(results[1]).toBe(REPEAT_NOTE);
    const completions = h.boundary.llama!.calls.completion;
    const lastAsk = completions[completions.length - 1][0] as { tools?: unknown[] };
    expect(lastAsk.tools ?? []).toHaveLength(0);
  });
});

describe('tool arguments in a chat (LiteRT model)', () => {
  const litertCall = (args: unknown) => ({ id: 'n1', name: 'convert_units', arguments: args }) as { name: string; arguments: Record<string, unknown> };
  const answers = (h: Harness): string[] => (h.boundary.litert.module.respondToToolCall.mock.calls as unknown[][]).map(c => String(c[1]));

  it('sends bad arguments back once, and does not run a repeated call', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('convert_units');
    h.render();

    await h.send('how far is a marathon in km', {
      toolCalls: [litertCall('{bad'), litertCall({ value: 26.2, from: 'miles', to: 'km' }), litertCall({ to: 'km', from: 'miles', value: 26.2 })],
      content: 'A marathon is about 42.2 km.',
    });

    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/A marathon is about 42\.2 km\./)).not.toBeNull(); }, { timeout: 8000 });
    const sent = answers(h);
    expect(sent[0]).toBe(REPAIR_NOTE);
    expect(sent[1]).toMatch(/26\.2 mi = 42\.1648 km/);
    expect(sent[2]).toBe(REPEAT_NOTE);
  });

  it('tells the model to answer now on a second bad call, not to call again', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('convert_units');
    h.render();

    await h.send('how far is a marathon in km', {
      toolCalls: [litertCall('{bad'), litertCall('{still bad')],
      content: 'A marathon is about 42.2 km.',
    });

    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/A marathon is about 42\.2 km\./)).not.toBeNull(); }, { timeout: 8000 });
    const sent = answers(h);
    expect(sent[0]).toBe(REPAIR_NOTE);
    expect(sent[1]).toMatch(/Do not call any more tools\. Answer now using the information you already have\./);
    expect(sent[1]).not.toMatch(/again with valid JSON/);
  });

  it('still answers the native call when the envelope is not valid JSON', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('convert_units');
    h.render();
    h.boundary.litert.scriptHang();
    await h.send('how far is a marathon in km', {});

    await h.rtl.waitFor(() => { expect(h.boundary.litert.module.sendMessage).toHaveBeenCalled(); });
    await h.rtl.act(async () => { h.boundary.litert.events.emit('litert_tool_call', '{"id":"t9","name":"convert_units","arguments":{bad'); });

    await h.rtl.waitFor(() => { expect(h.boundary.litert.module.respondToToolCall).toHaveBeenCalledWith('t9', REPAIR_NOTE); });
  });
});

describe('tool arguments in a chat (remote server)', () => {
  let server: ChatStreamServer | null = null;
  afterEach(() => { server?.restore(); server = null; });

  it('sends bad arguments back once and shows the answer', async () => {
    const ENDPOINT = 'http://192.168.1.20:1234';
    const MODEL_ID = 'qwen3-8b';
    const h = await setupChatScreen({ engine: 'llama', platform: 'android' });
    h.enableToolViaUI('convert_units');
    const { useRemoteServerStore, useAppStore } = require('../../../src/stores');
    const { llmService } = require('../../../src/services/llm');
    const { setActiveRemoteTextModelImpl } = require('../../../src/services/remoteServerManagerUtils');
    await llmService.unloadModel();
    useAppStore.getState().setActiveModelId(null);
    const original = global.fetch;
    const ok = (body: unknown): Response => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
    global.fetch = (async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString();
      if (u.endsWith('/v1/models')) return ok({ object: 'list', data: [{ id: MODEL_ID, object: 'model', owned_by: 'lmstudio' }] });
      return ({ ok: false, status: 404, json: async () => ({}), text: async () => '' }) as unknown as Response;
    }) as typeof global.fetch;
    try {
      const serverId = useRemoteServerStore.getState().addServer({ name: 'LM Studio', endpoint: ENDPOINT, providerType: 'openai-compatible' });
      await useRemoteServerStore.getState().discoverModels(serverId);
      await setActiveRemoteTextModelImpl(serverId, MODEL_ID);
    } finally { global.fetch = original; }

    const toolTurn = (args: string) => ({ sse: [
      { choices: [{ delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'convert_units', arguments: args } }] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      '[DONE]',
    ] });
    const textTurn = (text: string) => ({ sse: [
      { choices: [{ delta: { role: 'assistant', content: text } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
      '[DONE]',
    ] });
    server = installChatStreamServer();
    server.reply(toolTurn('{bad'), toolTurn(GOOD), textTurn('A marathon is about 42.2 km.'));
    h.render();

    await h.tapSend('how far is a marathon in km');
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/A marathon is about 42\.2 km\./)).not.toBeNull(); }, { timeout: 8000 });
    expect(toolMessages()[0]).toBe(REPAIR_NOTE);
    expect(toolMessages()[1]).toMatch(/26\.2 mi = 42\.1648 km/);
    expect(h.view!.queryByText(/Generation Error/i)).toBeNull();
  });
});
