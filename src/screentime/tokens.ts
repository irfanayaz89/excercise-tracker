import type { Selection } from './types';

/**
 * iPhone app codes (tokens) that iOS 26.5+ has expired. Apple can swap them for current ones
 * (`ManagedSettingsStore.refresh`), so before asking the user to pick their apps again the app tries
 * that, then puts the new codes everywhere the old ones were: the blocked and allowed lists, every
 * category, limit and lock time, and a change still waiting to apply.
 */

const isSelection = (v: unknown): v is Selection =>
  !!v &&
  typeof v === 'object' &&
  Array.isArray((v as Selection).apps) &&
  Array.isArray((v as Selection).categories) &&
  Array.isArray((v as Selection).domains);

/** Every app, category and site code in the rules, once each, by kind. */
export function tokensIn(value: unknown): Selection {
  const out = { apps: new Set<string>(), categories: new Set<string>(), domains: new Set<string>() };
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    if (isSelection(v)) {
      v.apps.forEach((x) => out.apps.add(x));
      v.categories.forEach((x) => out.categories.add(x));
      v.domains.forEach((x) => out.domains.add(x));
    }
    Object.values(v).forEach(walk);
  };
  walk(value);
  return { apps: [...out.apps], categories: [...out.categories], domains: [...out.domains] };
}

/** The same rules with every old code that has a new one swapped (lists de-duplicated, nothing else touched). */
export function swapTokens<T>(value: T, swap: Record<string, string>): T {
  if (!Object.keys(swap).length) return value;
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = walk(x);
    if (isSelection(v)) {
      const re = (xs: string[]) => [...new Set(xs.map((x) => swap[x] ?? x))];
      out.apps = re(v.apps);
      out.categories = re(v.categories);
      out.domains = re(v.domains);
    }
    return out;
  };
  return walk(value) as T;
}

/**
 * Ask the phone for current codes and swap them in. Null when nothing was swapped (older iOS, Apple
 * refused, or every code came back the same): the user is then asked to pick their apps again, as
 * before. A refresh that changes nothing doesn't count as fixed, or a list iOS keeps dropping would
 * be "fixed" silently on every launch while blocking nothing.
 */
export function refreshRules<T>(rules: T, refresh: ((current: Selection) => Record<string, string>) | undefined): T | null {
  if (!refresh) return null;
  const current = tokensIn(rules);
  if (!current.apps.length && !current.categories.length && !current.domains.length) return null;
  try {
    const swap = refresh(current);
    return Object.keys(swap).length ? swapTokens(rules, swap) : null;
  } catch {
    return null;
  }
}
