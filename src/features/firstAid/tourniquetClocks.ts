/**
 * The tourniquet clocks on the First aid screen: when each one went on, kept across the app being closed.
 * Each clock has a number (1, 2, 3) to match the mark on the person. The screen reads the store and calls
 * add and remove; it works out nothing else.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../../utils/generateId';

export interface TourniquetClock { id: string; label: number; appliedAt: number }

interface ClockState {
  /** Oldest first. */
  clocks: TourniquetClock[];
  /** A clock for a tourniquet put on now, numbered one above the highest number in use (1 when none are). */
  add(): void;
  remove(id: string): void;
}

let made = 0;
const newId = () => `${generateId()}-${(made++).toString(36)}`;

/** The well-formed clocks in a saved value; anything of another shape is left out, not trusted. */
function readClocks(saved: unknown): TourniquetClock[] {
  const list = typeof saved === 'object' && saved !== null ? (saved as { clocks?: unknown }).clocks : undefined;
  if (!Array.isArray(list)) return [];
  const read: TourniquetClock[] = [];
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { id, label, appliedAt } = entry as Record<string, unknown>;
    if (typeof id === 'string' && typeof label === 'number' && Number.isFinite(label)
      && typeof appliedAt === 'number' && Number.isFinite(appliedAt)) {
      read.push({ id, label, appliedAt });
    }
  }
  return read;
}

export const useTourniquetClocks = create<ClockState>()(persist(
  (set) => ({
    clocks: [],
    add: () => set(s => ({
      clocks: [...s.clocks, { id: newId(), label: Math.max(0, ...s.clocks.map(c => c.label)) + 1, appliedAt: Date.now() }],
    })),
    remove: (id) => set(s => ({ clocks: s.clocks.filter(c => c.id !== id) })),
  }),
  {
    name: '@fieldkit/tourniquet-clocks',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ clocks: s.clocks }),
    merge: (saved, current) => ({ ...current, clocks: readClocks(saved) }),
  },
));

const two = (n: number) => String(n).padStart(2, '0');

/** "On at 14:05": the local time the tourniquet went on, on a 24-hour clock. */
export function onAtText(appliedAt: number): string {
  const when = new Date(appliedAt);
  return `On at ${two(when.getHours())}:${two(when.getMinutes())}`;
}

/** The time since the tourniquet went on, in whole minutes, then hours and minutes. */
export function elapsedText(appliedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - appliedAt) / 60_000));
  if (minutes < 1) return 'Under 1 min ago';
  if (minutes < 60) return `${minutes} min ago`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 60)} h ${rest} min ago`;
}
