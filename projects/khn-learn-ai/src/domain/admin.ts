/**
 * Pure helpers of the admin console. Access rules here only shape the UI:
 * the database enforces them (is_admin / is_staff in RLS and RPCs).
 */
export type Role = 'member' | 'moderator' | 'admin';
export type AdminSection = 'overview' | 'users' | 'courses' | 'reports' | 'assistants' | 'subjects' | 'audit';

const MODERATOR_SECTIONS: readonly AdminSection[] = ['courses', 'reports'];

export function canAccess(role: Role, section: AdminSection): boolean {
  if (role === 'admin') return true;
  if (role === 'moderator') return MODERATOR_SECTIONS.includes(section);
  return false;
}

export const isStaffRole = (role: Role): boolean => role === 'admin' || role === 'moderator';

/** Models an administrator can assign to an assistant (all support effort and JSON output). */
export const ASSISTANT_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export type AssistantModel = (typeof ASSISTANT_MODELS)[number];
export const isKnownModel = (model: string): model is AssistantModel => (ASSISTANT_MODELS as readonly string[]).includes(model);

export const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];

/** Same bounds as the assistants_config check constraint. */
export const DAILY_LIMIT_MAX = 5000;

/** Parses a daily limit typed by an admin; null when invalid. */
export function parseDailyLimit(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= DAILY_LIMIT_MAX ? value : null;
}

export type DailyUsageRow = { day: string; requests: number; input_tokens: number; output_tokens: number; blocked: number };
export type UsageDay = { day: string; requests: number; tokens: number; blocked: number };

/** The last `days` UTC days, oldest first, zero-filled where the server returned no row. */
export function fillUsageDays(rows: DailyUsageRow[], days: number, now: Date = new Date()): UsageDay[] {
  const byDay = new Map(rows.map((r) => [r.day.slice(0, 10), r]));
  const out: UsageDay[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i)).toISOString().slice(0, 10);
    const row = byDay.get(key);
    out.push({
      day: key,
      requests: Number(row?.requests ?? 0),
      tokens: Number(row?.input_tokens ?? 0) + Number(row?.output_tokens ?? 0),
      blocked: Number(row?.blocked ?? 0),
    });
  }
  return out;
}

/** Clean axis maximum: the next 1, 2 or 5 × 10ⁿ at or above the value. */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const fraction = value / magnitude;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * magnitude;
}

/** Stat-tile number: full under 10 000, then compact (12,9 k / 1,2 M in French; 12.9K / 1.2M in English). */
export function compactNumber(value: number, locale: string): string {
  const format = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
  const abs = Math.abs(value);
  if (abs < 10_000) return format(value);
  const [scaled, unit] = abs >= 1_000_000 ? [value / 1_000_000, 'M'] : [value / 1_000, 'k'];
  // French separates the unit with a narrow no-break space; English writes 12.9K.
  return locale.startsWith('fr') ? `${format(scaled)} ${unit}` : `${format(scaled)}${unit.toUpperCase()}`;
}

/**
 * Moves a subject one step up (-1) or down (+1) and renumbers positions 1..n.
 * Returns only the rows whose position changes (the updates to send).
 */
export function moveSubject<T extends { id: string; position: number }>(subjects: T[], id: string, direction: -1 | 1): { id: string; position: number }[] {
  const ordered = [...subjects].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const index = ordered.findIndex((s) => s.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= ordered.length) return [];
  [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
  const before = new Map(subjects.map((s) => [s.id, s.position]));
  return ordered.map((s, i) => ({ id: s.id, position: i + 1 })).filter((s) => before.get(s.id) !== s.position);
}
