/**
 * The tourniquet clocks with their real store: a clock keeps the time it went on, survives the app being
 * closed, is labelled one above the highest label in use, and reads as a clock time and as time since.
 * Device leaf only: AsyncStorage (the jest mock).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { elapsedText, onAtText, useTourniquetClocks } from '../../../../src/features/firstAid/tourniquetClocks';

const KEY = '@fieldkit/tourniquet-clocks';
const clocks = () => useTourniquetClocks.getState().clocks;
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

/** A moment on the local clock, as the app reads it (the test does not depend on the machine's zone). */
const at = (hour: number, minute: number) => new Date(2026, 10, 27, hour, minute, 0).getTime();

describe('tourniquet clocks', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    await AsyncStorage.clear();
    useTourniquetClocks.setState({ clocks: [] });
  });
  afterEach(() => { jest.useRealTimers(); });

  it('adds a clock with the time it went on, labelled 1, 2, 3', () => {
    jest.setSystemTime(at(14, 5));
    useTourniquetClocks.getState().add();
    jest.setSystemTime(at(14, 9));
    useTourniquetClocks.getState().add();
    expect(clocks().map(c => [c.label, c.appliedAt])).toEqual([[1, at(14, 5)], [2, at(14, 9)]]);
  });

  it('labels a new clock one above the highest label, and 1 when none are left', () => {
    const { add, remove } = useTourniquetClocks.getState();
    add(); add(); add();
    remove(clocks()[0].id);
    add();
    expect(clocks().map(c => c.label)).toEqual([2, 3, 4]);
    for (const c of [...clocks()]) remove(c.id);
    add();
    expect(clocks().map(c => c.label)).toEqual([1]);
  });

  it('removes only the clock asked for', () => {
    const { add, remove } = useTourniquetClocks.getState();
    add(); add();
    const [first, second] = clocks();
    remove(first.id);
    expect(clocks()).toEqual([second]);
  });

  it('gives every clock its own id', () => {
    const { add } = useTourniquetClocks.getState();
    add(); add(); add();
    expect(new Set(clocks().map(c => c.id)).size).toBe(3);
  });

  it('keeps the clocks across a restart', async () => {
    jest.setSystemTime(at(23, 50));
    useTourniquetClocks.getState().add();
    await flush();
    expect(await AsyncStorage.getItem(KEY)).toContain(String(at(23, 50)));

    // The app starts again: a fresh copy of the store reads what the phone kept.
    let restarted!: typeof useTourniquetClocks;
    jest.isolateModules(() => {
      restarted = require('../../../../src/features/firstAid/tourniquetClocks').useTourniquetClocks;
    });
    await flush();
    expect(restarted.getState().clocks.map(c => [c.label, c.appliedAt])).toEqual([[1, at(23, 50)]]);
  });

  it('leaves out saved clocks that are not well formed', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({ state: { clocks: [
      { id: 'a', label: 1, appliedAt: at(9, 0) },
      { id: 'b', label: 'two', appliedAt: at(9, 5) },
      { label: 3, appliedAt: at(9, 6) },
      'junk',
    ] }, version: 0 }));
    await useTourniquetClocks.persist.rehydrate();
    expect(clocks()).toEqual([{ id: 'a', label: 1, appliedAt: at(9, 0) }]);
  });

  it('shows when it went on as 24-hour time', () => {
    expect(onAtText(at(23, 50))).toBe('On at 23:50');
    expect(onAtText(at(7, 5))).toBe('On at 07:05');
    expect(onAtText(at(0, 0))).toBe('On at 00:00');
  });

  it('shows the time since, in minutes and then hours', () => {
    const on = at(23, 50);
    expect(elapsedText(on, on + 20_000)).toBe('Under 1 min ago');
    expect(elapsedText(on, on + 60_000)).toBe('1 min ago');
    expect(elapsedText(on, on + 12 * 60_000)).toBe('12 min ago');
    expect(elapsedText(on, on + 59 * 60_000 + 59_000)).toBe('59 min ago');
    expect(elapsedText(on, on + 75 * 60_000)).toBe('1 h 15 min ago');
    expect(elapsedText(on, on + 120 * 60_000)).toBe('2 h ago');
  });

  it('reads a clock set back below the time it went on as under a minute', () => {
    expect(elapsedText(at(12, 0), at(11, 0))).toBe('Under 1 min ago');
  });
});
