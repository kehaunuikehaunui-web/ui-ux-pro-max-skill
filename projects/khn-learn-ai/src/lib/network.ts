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
