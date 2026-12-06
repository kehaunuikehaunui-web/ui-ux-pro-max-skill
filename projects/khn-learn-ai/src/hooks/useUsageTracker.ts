import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getDb } from '@/db/client';
import { addUsageSeconds } from '@/db/learning';
import { queryClient, qk } from '@/lib/query';

const FLUSH_MS = 30_000;

/**
 * Counts foreground time of the active profile (local, per device). Feeds the
 * parental activity view and the child daily time limit.
 */
export function useUsageTracker(learnerId: string | null): void {
  useEffect(() => {
    if (!learnerId) return;
    let since: number | null = AppState.currentState === 'active' ? Date.now() : null;

    const flush = () => {
      if (since === null) return;
      const now = Date.now();
      const seconds = (now - since) / 1000;
      since = now;
      void addUsageSeconds(getDb(), learnerId, seconds)
        .then(() => queryClient.invalidateQueries({ queryKey: qk.usage(learnerId) }))
        .catch((error) => console.warn('[usage] could not record time', error));
    };

    const interval = setInterval(flush, FLUSH_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') since ??= Date.now();
      else {
        flush();
        since = null;
      }
    });
    return () => {
      flush();
      clearInterval(interval);
      sub.remove();
    };
  }, [learnerId]);
}
