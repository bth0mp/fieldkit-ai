import { AppState } from 'react-native';
import { act } from '@testing-library/react-native';
import { startIdleModelUnload, IDLE_UNLOAD_MS } from '../../../src/services/idleModelUnload';
import { activeModelService } from '../../../src/services/activeModelService';
import { generationService } from '../../../src/services/generationService';

jest.mock('../../../src/services/activeModelService', () => ({
  activeModelService: { unloadAllModels: jest.fn().mockResolvedValue({}) },
}));

describe('unloading models after 10 minutes in the background', () => {
  let change: (s: string) => void;
  let stop: () => void;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
      change = fn;
      return { remove: jest.fn() };
    }) as any);
    stop = startIdleModelUnload();
  });
  afterEach(() => { stop(); jest.useRealTimers(); jest.restoreAllMocks(); });

  it('unloads (keeping the selection) once the delay has passed in the background', async () => {
    change('background');
    await act(async () => { jest.advanceTimersByTime(IDLE_UNLOAD_MS - 1000); });
    expect(activeModelService.unloadAllModels).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(activeModelService.unloadAllModels).toHaveBeenCalledWith(true);
  });

  it('does not unload when the app comes back first', async () => {
    change('background');
    await act(async () => { jest.advanceTimersByTime(IDLE_UNLOAD_MS / 2); });
    change('active');
    await act(async () => { jest.advanceTimersByTime(IDLE_UNLOAD_MS); });
    expect(activeModelService.unloadAllModels).not.toHaveBeenCalled();
  });

  it('waits while a reply is running and unloads after it ends', async () => {
    let running = true;
    jest.spyOn(generationService, 'isTurnInFlight').mockImplementation(() => running);
    change('background');
    await act(async () => { jest.advanceTimersByTime(IDLE_UNLOAD_MS); });
    expect(activeModelService.unloadAllModels).not.toHaveBeenCalled();
    running = false;
    await act(async () => { jest.advanceTimersByTime(IDLE_UNLOAD_MS); });
    expect(activeModelService.unloadAllModels).toHaveBeenCalledTimes(1);
  });
});
