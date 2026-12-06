import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStateStorage } from '@/lib/kv';

export type Role = 'member' | 'moderator' | 'admin';
export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type SessionState = {
  status: AuthStatus;
  userId: string | null;
  email: string | null;
  role: Role;
  /** Learner profile currently using the app (self or a child). */
  activeLearnerId: string | null;
  /** One-shot navigation requested by onboarding once the app is shown. */
  pendingAction: 'addChild' | null;
  setPendingAction: (action: 'addChild' | null) => void;
  setSignedIn: (u: { userId: string; email: string | null }) => void;
  setSignedOut: () => void;
  setRole: (role: Role) => void;
  setActiveLearner: (id: string | null) => void;
};

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      status: 'loading',
      userId: null,
      email: null,
      role: 'member',
      activeLearnerId: null,
      pendingAction: null,
      setPendingAction: (pendingAction) => set({ pendingAction }),
      setSignedIn: ({ userId, email }) => set({ status: 'signedIn', userId, email }),
      setSignedOut: () => set({ status: 'signedOut', userId: null, email: null, role: 'member' }),
      setRole: (role) => set({ role }),
      setActiveLearner: (activeLearnerId) => set({ activeLearnerId }),
    }),
    {
      name: 'khn.session.v1',
      storage: createJSONStorage(() => kvStateStorage),
      // Only the active profile is remembered; auth state comes from Supabase.
      partialize: ({ activeLearnerId }) => ({ activeLearnerId }),
    },
  ),
);
