/**
 * The two context figures a chat can be budgeted against: the remote server's own for its active model
 * (the context setting when it reports none), and llama.cpp's setting. Which applies is decided in
 * engines.activeContextTokens by the engine that answers, tested here too.
 */
import { localContextTokens, remoteContextTokens } from '../../../src/services/contextWindow';
import { activeContextTokens } from '../../../src/services/engines';
import { useAppStore } from '../../../src/stores/appStore';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { llmService } from '../../../src/services/llm';
import { providerRegistry } from '../../../src/services/providers';

const model = (maxContextLength?: number) => ({
  id: 'qwen3-8b', name: 'qwen3-8b', serverId: 's1',
  capabilities: { supportsVision: false, supportsToolCalling: false, supportsThinking: false, maxContextLength },
  lastUpdated: '',
});

let savedContext = 0;
beforeEach(() => { savedContext = llmService.getPerformanceSettings().contextLength; });
afterEach(() => {
  llmService.updatePerformanceSettings({ contextLength: savedContext });
  jest.restoreAllMocks();
  useRemoteServerStore.setState({ activeServerId: null, activeRemoteTextModelId: null, discoveredModels: {} });
});

describe('remoteContextTokens', () => {
  it("a remote model is budgeted at the server's context for it", () => {
    useAppStore.setState(s => ({ settings: { ...s.settings, contextLength: 4096 } }));
    useRemoteServerStore.setState({ activeServerId: 's1', activeRemoteTextModelId: 'qwen3-8b', discoveredModels: { s1: [model(32768)] as never } });
    expect(remoteContextTokens()).toBe(32768);
  });

  it('a remote model that reports no context uses the context setting, as before', () => {
    useAppStore.setState(s => ({ settings: { ...s.settings, contextLength: 8192 } }));
    useRemoteServerStore.setState({ activeServerId: 's1', activeRemoteTextModelId: 'qwen3-8b', discoveredModels: { s1: [model()] as never } });
    expect(remoteContextTokens()).toBe(8192);
  });

  it('with no setting either, the app default', () => {
    useAppStore.setState(s => ({ settings: { ...s.settings, contextLength: 0 } }));
    useRemoteServerStore.setState({ activeServerId: 's1', activeRemoteTextModelId: null, discoveredModels: {} });
    expect(remoteContextTokens()).toBe(4096);
  });
});

describe('localContextTokens', () => {
  it("is llama.cpp's setting, or the app default when unset", () => {
    llmService.updatePerformanceSettings({ contextLength: 2048 });
    expect(localContextTokens()).toBe(2048);
    llmService.updatePerformanceSettings({ contextLength: 0 });
    expect(localContextTokens()).toBe(4096);
  });
});

describe('activeContextTokens', () => {
  it('uses the local context when a local model is loaded, even with a server selected', () => {
    llmService.updatePerformanceSettings({ contextLength: 2048 });
    useRemoteServerStore.setState({ activeServerId: 's1', activeRemoteTextModelId: null, discoveredModels: { s1: [model(32768)] as never } });
    jest.spyOn(providerRegistry, 'hasProvider').mockReturnValue(true);
    jest.spyOn(llmService, 'isModelLoaded').mockReturnValue(true);
    expect(activeContextTokens()).toBe(2048);
  });

  it("uses the server's context when a remote model is chosen", () => {
    llmService.updatePerformanceSettings({ contextLength: 2048 });
    useRemoteServerStore.setState({ activeServerId: 's1', activeRemoteTextModelId: 'qwen3-8b', discoveredModels: { s1: [model(32768)] as never } });
    jest.spyOn(providerRegistry, 'hasProvider').mockReturnValue(true);
    expect(activeContextTokens()).toBe(32768);
  });

  it('uses the local context with no server', () => {
    llmService.updatePerformanceSettings({ contextLength: 2048 });
    expect(activeContextTokens()).toBe(2048);
  });
});
