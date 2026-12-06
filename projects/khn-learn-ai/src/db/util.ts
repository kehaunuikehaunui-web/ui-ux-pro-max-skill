export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export const nowIso = () => new Date().toISOString();
export const bool = (v: unknown) => v === 1 || v === true || v === '1';
export const int = (b: boolean) => (b ? 1 : 0);
