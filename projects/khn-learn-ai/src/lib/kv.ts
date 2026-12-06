import Storage from 'expo-sqlite/kv-store';

/**
 * Small persistent key-value store for non-secret preferences (theme,
 * language, active learner id, sync cursors). Native: SQLite-backed.
 * Web: see kv.web.ts. Never store tokens or secrets here (use secure-storage).
 */
export const kv = {
  get(key: string): Promise<string | null> {
    return Storage.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    await Storage.setItemAsync(key, value);
  },
  async remove(key: string): Promise<void> {
    await Storage.removeItemAsync(key);
  },
};

/** zustand `persist` compatible adapter. */
export const kvStateStorage = {
  getItem: (name: string) => kv.get(name),
  setItem: (name: string, value: string) => kv.set(name, value),
  removeItem: (name: string) => kv.remove(name),
};
