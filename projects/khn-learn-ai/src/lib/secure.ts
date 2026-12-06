import * as SecureStore from 'expo-secure-store';

/**
 * Small secrets (encryption keys, parental PIN hash) in the OS keystore
 * (iOS Keychain / Android Keystore). Keys: [A-Za-z0-9._-]+, values < 2 KB.
 */
export const secure = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
