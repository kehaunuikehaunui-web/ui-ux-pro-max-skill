/**
 * Web has no OS keystore: values go to localStorage (same-origin only).
 * The web build is a preview/QA target; the mobile apps use the keystore.
 */
function store(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const secure = {
  get: async (key: string) => store()?.getItem(`secure:${key}`) ?? null,
  set: async (key: string, value: string) => store()?.setItem(`secure:${key}`, value),
  remove: async (key: string) => store()?.removeItem(`secure:${key}`),
};
