import { useEffect, useState } from 'react';

import { useSession } from './session';
import { useSettings } from './settings';

const hydrated = () => useSettings.persist.hasHydrated() && useSession.persist.hasHydrated();

/** Persisted stores load asynchronously: wait before taking routing decisions. */
export function useStoresHydrated(): boolean {
  const [ready, setReady] = useState(hydrated);
  useEffect(() => {
    const check = () => setReady(hydrated());
    const offSettings = useSettings.persist.onFinishHydration(check);
    const offSession = useSession.persist.onFinishHydration(check);
    check();
    return () => {
      offSettings();
      offSession();
    };
  }, []);
  return ready;
}
