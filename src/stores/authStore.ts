import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createHydrationGatedStorage } from '../utils/hydrationGatedStorage';

interface AuthState {
  isEnabled: boolean;
  isLocked: boolean;
  failedAttempts: number;
  lockoutUntil: number | null;
  lastBackgroundTime: number | null;

  // Actions
  setEnabled: (enabled: boolean) => void;
  setLocked: (locked: boolean) => void;
  recordFailedAttempt: () => boolean; // Returns true if lockout triggered
  resetFailedAttempts: () => void;
  setLastBackgroundTime: (time: number | null) => void;
  checkLockout: () => boolean; // Returns true if currently locked out
  getLockoutRemaining: () => number; // Returns seconds remaining
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION = 5 * 60 * 1000; // 5 minutes in milliseconds

// ponytail: the lockout counts down on the monotonic clock (performance.now) while the app runs, so moving the
// phone's clock forward does nothing. The wall-clock deadline is saved only so a cold start can pick the lockout
// up again. Across a restart or reboot a monotonic clock cannot be read, so the wall clock is all there is: if it
// now reads before the lockout began it was moved back, and the full lockout starts again. A clock moved forward
// before a restart still ends a lockout early; telling that from a long wait needs a native elapsedRealtime plus
// a boot id, which is not worth the code for a 5-minute lockout.
let tracked: { until: number; monoEnd: number } | null = null;
const mono = () => performance.now();

type PersistedAuthState = Pick<AuthState, 'isEnabled' | 'failedAttempts' | 'lockoutUntil'>;
const authStorage = createHydrationGatedStorage<PersistedAuthState>();

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      /** The monotonic time the saved lockout ends; the first look after a start works it out from the wall clock. */
      const monoEndOf = (): number | null => {
        const { lockoutUntil } = get();
        if (!lockoutUntil) { tracked = null; return null; }
        if (tracked && tracked.until === lockoutUntil) return tracked.monoEnd;
        const now = Date.now();
        let until = lockoutUntil;
        const startedAt = until - LOCKOUT_DURATION;
        if (now < startedAt) {
          until = now + LOCKOUT_DURATION;
          set({ lockoutUntil: until });
        }
        tracked = { until, monoEnd: mono() + Math.max(0, until - now) };
        return tracked.monoEnd;
      };
      return {
      isEnabled: false,
      isLocked: true, // Always start locked if enabled
      failedAttempts: 0,
      lockoutUntil: null,
      lastBackgroundTime: null,

      setEnabled: (enabled) => {
        set({ isEnabled: enabled, isLocked: enabled });
      },

      setLocked: (locked) => {
        set({ isLocked: locked });
      },

      recordFailedAttempt: () => {
        const { failedAttempts } = get();
        const newAttempts = failedAttempts + 1;

        if (newAttempts >= MAX_FAILED_ATTEMPTS) {
          const lockoutUntil = Date.now() + LOCKOUT_DURATION;
          tracked = { until: lockoutUntil, monoEnd: mono() + LOCKOUT_DURATION };
          set({
            failedAttempts: newAttempts,
            lockoutUntil,
          });
          return true;
        }

        set({ failedAttempts: newAttempts });
        return false;
      },

      resetFailedAttempts: () => {
        set({ failedAttempts: 0, lockoutUntil: null });
      },

      setLastBackgroundTime: (time) => {
        set({ lastBackgroundTime: time });
      },

      checkLockout: () => {
        const end = monoEndOf();
        if (end === null) return false;

        if (mono() >= end) {
          tracked = null;
          set({ lockoutUntil: null, failedAttempts: 0 });
          return false;
        }

        return true;
      },

      getLockoutRemaining: () => {
        const end = monoEndOf();
        if (end === null) return 0;
        return Math.ceil(Math.max(0, end - mono()) / 1000);
      },
      };
    },
    {
      name: 'local-llm-auth-storage',
      storage: authStorage.storage,
      onRehydrateStorage: authStorage.onRehydrateStorage(),
      merge: authStorage.merge<AuthState>(),
      partialize: (state) => ({
        isEnabled: state.isEnabled,
        failedAttempts: state.failedAttempts,
        lockoutUntil: state.lockoutUntil,
      }),
    }
  )
);
authStorage.attach(useAuthStore);
