import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import { getDb } from '@/db/client';
import { GUEST_OWNER, listLearners, updateLearnerLocal } from '@/db/people';
import { rekeyLearner } from '@/db/sync';
import type { Learner } from '@/db/types';
import { onReconnect } from '@/lib/network';
import { queryClient, qk } from '@/lib/query';
import { supabase } from '@/lib/supabase';
import { refreshCatalogue, refreshStaleDownloads } from '@/services/catalogue';
import { scheduleSync, syncNow } from '@/services/sync';
import { useStoresHydrated } from '@/stores/hydration';
import { useSession, type Role } from '@/stores/session';
import { useSettings } from '@/stores/settings';

export type BootState = 'loading' | 'auth' | 'onboarding' | 'app';

type SessionContextValue = {
  boot: BootState;
  /** Profile currently learning (self or child), null before onboarding. */
  learner: Learner | null;
  /** All profiles of the account (or the local guest profile). */
  learners: Learner[];
  ownerId: string | null;
  isGuest: boolean;
  isChildMode: boolean;
  /** The account holder's own profile (null for guests before onboarding). */
  selfLearner: Learner | null;
  refreshLearners: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const SYNC_INTERVAL_MS = 5 * 60_000;

/** Moves a guest's local progress to the account after sign-in (once). */
async function adoptGuestData(userId: string): Promise<void> {
  const db = getDb();
  const guest = (await listLearners(db, GUEST_OWNER)).find((l) => l.kind === 'self');
  const self = (await listLearners(db, userId)).find((l) => l.kind === 'self');
  if (!guest || !self) return;
  if (!self.onboarded && guest.onboarded) {
    await updateLearnerLocal(db, self.id, {
      level: guest.level,
      goals: guest.goals,
      subjects: guest.subjects,
      dailyGoalXp: guest.dailyGoalXp,
      avatarTone: guest.avatarTone,
      onboarded: true,
    });
  }
  await rekeyLearner(db, guest.id, self.id);
  scheduleSync(500);
}

export function SessionProvider({ children }: PropsWithChildren) {
  const status = useSession((s) => s.status);
  const userId = useSession((s) => s.userId);
  const activeLearnerId = useSession((s) => s.activeLearnerId);
  const guestMode = useSettings((s) => s.guestMode);
  const hydrated = useStoresHydrated();
  const [accountReady, setAccountReady] = useState<string | null>(null);
  const bootstrapping = useRef<string | null>(null);

  // 1. Auth state (no Supabase calls inside the callback: they could deadlock).
  useEffect(() => {
    if (!supabase) {
      useSession.getState().setSignedOut();
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const user = data.session?.user;
      if (user) useSession.getState().setSignedIn({ userId: user.id, email: user.email ?? null });
      else useSession.getState().setSignedOut();
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user;
      if (user) useSession.getState().setSignedIn({ userId: user.id, email: user.email ?? null });
      else if (event === 'SIGNED_OUT') useSession.getState().setSignedOut();
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // 2. Account bootstrap: role, first sync (pulls profiles), guest data adoption.
  useEffect(() => {
    if (status !== 'signedIn' || !userId || !supabase || bootstrapping.current === userId) return;
    bootstrapping.current = userId;
    const client = supabase;
    void (async () => {
      try {
        const { data } = await client.from('profiles').select('role').eq('id', userId).maybeSingle();
        if (data?.role) useSession.getState().setRole(data.role as Role);
      } catch {
        // Offline: keep the last known role (member by default).
      }
      await syncNow();
      try {
        await adoptGuestData(userId);
      } catch (error) {
        console.warn('[session] guest data adoption failed', error);
      }
      if (useSettings.getState().guestMode) useSettings.getState().setGuestMode(false);
      await queryClient.invalidateQueries({ queryKey: ['learners'] });
      setAccountReady(userId);
    })();
  }, [status, userId]);

  // Signing out forgets the bootstrap, so the next sign-in (same account included) runs it again.
  useEffect(
    () =>
      useSession.subscribe((state, prev) => {
        if (state.status === 'signedOut' && prev.status !== 'signedOut') {
          bootstrapping.current = null;
          setAccountReady(null);
        }
      }),
    [],
  );

  // 3. Catalogue + background sync (start, foreground, back online, every few minutes).
  useEffect(() => {
    if (status === 'loading') return;
    const refresh = () => {
      void refreshCatalogue()
        .then((ok) => (ok ? refreshStaleDownloads() : 0))
        .catch((error) => console.warn('[catalogue] refresh failed', error));
      if (status === 'signedIn') void syncNow();
    };
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const stopReconnect = onReconnect(refresh);
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && status === 'signedIn') void syncNow();
    }, SYNC_INTERVAL_MS);
    return () => {
      sub.remove();
      stopReconnect();
      clearInterval(interval);
    };
  }, [status]);

  const ownerId = status === 'signedIn' ? userId : guestMode ? GUEST_OWNER : null;
  const learnersQuery = useQuery({
    queryKey: qk.learners(ownerId),
    queryFn: () => listLearners(getDb(), ownerId as string),
    enabled: !!ownerId && hydrated,
    staleTime: Infinity,
  });
  const learners = useMemo(() => learnersQuery.data ?? [], [learnersQuery.data]);
  const selfLearner = learners.find((l) => l.kind === 'self') ?? null;
  const learner = learners.find((l) => l.id === activeLearnerId) ?? selfLearner;

  useEffect(() => {
    if (learner && learner.id !== activeLearnerId) useSession.getState().setActiveLearner(learner.id);
  }, [learner, activeLearnerId]);

  const boot: BootState = useMemo(() => {
    if (!hydrated || status === 'loading') return 'loading';
    if (status === 'signedOut' && !guestMode) return 'auth';
    if (status === 'signedIn' && accountReady !== userId) return 'loading';
    if (learnersQuery.isPending) return 'loading';
    if (!learner || !learner.onboarded) return 'onboarding';
    return 'app';
  }, [hydrated, status, guestMode, accountReady, userId, learnersQuery.isPending, learner]);

  const refreshLearners = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['learners'] });
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      boot,
      learner,
      learners,
      ownerId,
      isGuest: status !== 'signedIn',
      isChildMode: learner?.kind === 'child',
      selfLearner,
      refreshLearners,
    }),
    [boot, learner, learners, ownerId, status, selfLearner, refreshLearners],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useAppSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useAppSession must be used inside <SessionProvider>');
  return value;
}

/** Active learner, for screens that are only reachable once onboarded. */
export function useLearner(): Learner {
  const { learner } = useAppSession();
  if (!learner) throw new Error('no_active_learner');
  return learner;
}
