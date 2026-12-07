import * as Network from 'expo-network';

import { onReconnect } from '../network';

jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(),
  useNetworkState: jest.fn(),
  getNetworkStateAsync: jest.fn(),
}));

type Listener = (state: { isConnected?: boolean; isInternetReachable?: boolean | null }) => void;

function setup() {
  let listener: Listener = () => {};
  const remove = jest.fn();
  (Network.addNetworkStateListener as jest.Mock).mockImplementation((l: Listener) => {
    listener = l;
    return { remove };
  });
  const callback = jest.fn();
  const stop = onReconnect(callback);
  return { emit: (state: Parameters<Listener>[0]) => listener(state), callback, stop, remove };
}

describe('onReconnect', () => {
  it('fires once when the device comes back online', () => {
    const { emit, callback } = setup();
    emit({ isConnected: true, isInternetReachable: true });
    expect(callback).not.toHaveBeenCalled();
    emit({ isConnected: false, isInternetReachable: false });
    emit({ isConnected: true, isInternetReachable: true });
    emit({ isConnected: true, isInternetReachable: true });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('treats unknown reachability as online, and a lost internet link as offline', () => {
    const { emit, callback } = setup();
    emit({ isConnected: true, isInternetReachable: false });
    emit({ isConnected: true, isInternetReachable: null });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('stops listening when unsubscribed', () => {
    const { stop, remove } = setup();
    stop();
    expect(remove).toHaveBeenCalled();
  });
});
