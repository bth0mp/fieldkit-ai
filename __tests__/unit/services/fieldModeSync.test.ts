import { act } from '@testing-library/react-native';
import { startFieldModeSync } from '../../../src/services/fieldModeSync';
import { activeModelService } from '../../../src/services/activeModelService';
import { generationService } from '../../../src/services/generationService';
import { useAppStore } from '../../../src/stores/appStore';

jest.mock('../../../src/services/activeModelService', () => ({
  activeModelService: {
    getActiveModels: jest.fn(),
    getLoadedModelIds: jest.fn(),
    unloadTextModel: jest.fn().mockResolvedValue(undefined),
    loadTextModel: jest.fn().mockResolvedValue(undefined),
  },
}));

const model = { id: 'm1', engine: 'llama' } as any;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('Field mode with a model already loaded', () => {
  let stop: () => void;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    (activeModelService.getActiveModels as jest.Mock).mockReturnValue({ text: { isLoaded: true } });
    (activeModelService.getLoadedModelIds as jest.Mock).mockReturnValue({ textModelId: 'm1', imageModelId: null });
    useAppStore.setState({ downloadedModels: [model] } as any);
    useAppStore.getState().updateSettings({ fieldMode: false, contextLength: 4096 });
    stop = startFieldModeSync();
  });
  afterEach(() => { stop(); jest.useRealTimers(); jest.restoreAllMocks(); });

  it('reloads the model when Field mode turns on and the saved context is longer than the cap', async () => {
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    expect(activeModelService.unloadTextModel).toHaveBeenCalledWith(true);
    expect(activeModelService.loadTextModel).toHaveBeenCalledWith('m1');
  });

  it('leaves the model alone when the cap would change nothing', async () => {
    useAppStore.getState().updateSettings({ contextLength: 2048 });
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
  });

  it('does nothing when no model is loaded', async () => {
    (activeModelService.getActiveModels as jest.Mock).mockReturnValue({ text: { isLoaded: false } });
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
  });

  it('waits for a running reply to end before reloading', async () => {
    let running = true;
    jest.spyOn(generationService, 'isTurnInFlight').mockImplementation(() => running);
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    await act(async () => { jest.advanceTimersByTime(6000); });
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
    running = false;
    await act(async () => { jest.advanceTimersByTime(2000); });
    await flush();
    expect(activeModelService.loadTextModel).toHaveBeenCalledWith('m1');
  });

  it('drops the wait when Field mode is turned off again', async () => {
    jest.spyOn(generationService, 'isTurnInFlight').mockReturnValue(true);
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    useAppStore.getState().updateSettings({ fieldMode: false });
    jest.spyOn(generationService, 'isTurnInFlight').mockReturnValue(false);
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
  });

  it('reloads the model at its saved context when Field mode turns off', async () => {
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    jest.clearAllMocks();
    useAppStore.getState().updateSettings({ fieldMode: false });
    await flush();
    expect(activeModelService.unloadTextModel).toHaveBeenCalledWith(true);
    expect(activeModelService.loadTextModel).toHaveBeenCalledWith('m1');
  });

  it('does not reload on turning off when no model is loaded', async () => {
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    jest.clearAllMocks();
    (activeModelService.getActiveModels as jest.Mock).mockReturnValue({ text: { isLoaded: false } });
    useAppStore.getState().updateSettings({ fieldMode: false });
    await flush();
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
  });

  it('does not reload on turning off when a remote model is active', async () => {
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    jest.clearAllMocks();
    (activeModelService.getLoadedModelIds as jest.Mock).mockReturnValue({ textModelId: 'remote-1', imageModelId: null });
    useAppStore.getState().updateSettings({ fieldMode: false });
    await flush();
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
  });

  it('waits for a running reply to end before reloading on turning off', async () => {
    useAppStore.getState().updateSettings({ fieldMode: true });
    await flush();
    jest.clearAllMocks();
    let running = true;
    jest.spyOn(generationService, 'isTurnInFlight').mockImplementation(() => running);
    useAppStore.getState().updateSettings({ fieldMode: false });
    await flush();
    await act(async () => { jest.advanceTimersByTime(6000); });
    expect(activeModelService.unloadTextModel).not.toHaveBeenCalled();
    running = false;
    await act(async () => { jest.advanceTimersByTime(2000); });
    await flush();
    expect(activeModelService.loadTextModel).toHaveBeenCalledWith('m1');
  });
});
