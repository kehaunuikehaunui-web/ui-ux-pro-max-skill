/** Web implementation of the preference store (browser localStorage). */
function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const kv = {
  async get(key: string): Promise<string | null> {
    return storage()?.getItem(key) ?? null;
  },
  async set(key: string, value: string): Promise<void> {
    storage()?.setItem(key, value);
  },
  async remove(key: string): Promise<void> {
    storage()?.removeItem(key);
  },
};

export const kvStateStorage = {
  getItem: (name: string) => kv.get(name),
  setItem: (name: string, value: string) => kv.set(name, value),
  removeItem: (name: string) => kv.remove(name),
};
