import * as Network from 'expo-network';

/** Online unless the OS says otherwise (unknown reachability counts as online). */
export function useOnline(): boolean {
  const state = Network.useNetworkState();
  if (state.isInternetReachable === false) return false;
  return state.isConnected !== false;
}

export async function isOnline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isInternetReachable !== false && state.isConnected !== false;
  } catch {
    return true;
  }
}

/**
 * Calls `callback` each time the device goes from offline to online, so work
 * recorded offline is pushed right away instead of at the next periodic sync.
 */
export function onReconnect(callback: () => void): () => void {
  let offline = false;
  const subscription = Network.addNetworkStateListener((state) => {
    const online = state.isInternetReachable !== false && state.isConnected !== false;
    if (online && offline) callback();
    offline = !online;
  });
  return () => subscription.remove();
}
