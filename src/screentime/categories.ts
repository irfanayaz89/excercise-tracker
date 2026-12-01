import type { AppCategory, RulesCore, Selection } from './types';

/**
 * The user's own categories (docs: reports/Custom app groups and block lists.md). A category is a
 * named list made once and used by any rule. Rules keep a linked copy of its apps, so a category
 * edit reaches every rule that uses it, and the easing-waits checks see it like any other edit.
 *
 * Overlap: an app can be in several categories. Nothing here lets one category open an app another
 * blocks: iPhone itself combines every shield ("the most restrictive setting always wins"), and
 * Android follows the same rule. Only Always allowed beats a block.
 */

export const MAX_CATEGORIES = 8;
/** Names offered when making one; the user fills each with their own apps. */
export const CATEGORY_PRESETS = ['Social', 'Video', 'Games', 'Chat', 'News', 'Shopping'] as const;

const EMPTY: Selection = { apps: [], categories: [], domains: [] };

/** Everything in any of the lists, once each. */
export function union(...lists: Selection[]): Selection {
  const merge = (k: keyof Selection) => [...new Set(lists.flatMap((l) => l[k]))];
  return { apps: merge('apps'), categories: merge('categories'), domains: merge('domains') };
}

/** Items in both lists. */
export function shared(a: Selection, b: Selection): Selection {
  const both = (k: keyof Selection) => a[k].filter((x) => b[k].includes(x));
  return { apps: both('apps'), categories: both('categories'), domains: both('domains') };
}

export const size = (s: Selection) => s.apps.length + s.categories.length + s.domains.length;

/** The blocked list in force: the apps picked into it, and every category marked always blocked. */
export function mainList(c: Pick<RulesCore, 'blocked' | 'categories' | 'blockedCats'>): Selection {
  const cats = (c.categories ?? []).filter((x) => (c.blockedCats ?? []).includes(x.id));
  return cats.length ? union(c.blocked, ...cats.map((x) => x.apps)) : c.blocked;
}

/**
 * Bring every rule in step with the categories: linked limits and lock times get the category's
 * apps, and links to a category that's gone are dropped (the rule keeps the apps it had, so
 * deleting a category never quietly unblocks anything a rule still uses).
 */
export function linkCategories<T extends RulesCore>(c: T): T {
  const byId = new Map((c.categories ?? []).map((x) => [x.id, x]));
  const unlink = <R extends { catId?: string }>(r: R): R => {
    const out = { ...r };
    delete out.catId;
    return out;
  };
  return {
    ...c,
    blockedCats: (c.blockedCats ?? []).filter((id) => byId.has(id)),
    appLimits: c.appLimits.map((l) => {
      if (!l.catId) return l;
      const cat = byId.get(l.catId);
      return cat ? { ...l, apps: cat.apps } : unlink(l);
    }),
    // A lock time linked to a category locks that category's list (never "main" or "all").
    lockTimes: c.lockTimes.map((l) => {
      if (!l.catId) return l;
      const cat = byId.get(l.catId);
      return cat ? { ...l, apps: cat.apps } : unlink(l);
    }),
  };
}

/** Where a category is used, in words: "Always blocked", "Limit: Evenings", "Lock: Work". */
export function usesOf(c: RulesCore, id: string): string[] {
  return [
    ...(c.blockedCats.includes(id) ? ['Always blocked'] : []),
    ...c.appLimits.filter((l) => l.catId === id).map((l) => `Limit: ${l.name}`),
    ...c.lockTimes.filter((l) => l.catId === id).map((l) => `Lock: ${l.name}`),
  ];
}

/**
 * Other categories that share items with this one, and how many. iPhone tokens are opaque, but the
 * same app picked twice gives the same token, so shared items can still be counted.
 */
export function overlapsOf(c: RulesCore, cat: AppCategory): { id: string; name: string; count: number }[] {
  return c.categories
    .filter((x) => x.id !== cat.id)
    .map((x) => ({ id: x.id, name: x.name, count: size(shared(cat.apps, x.apps)) }))
    .filter((x) => x.count > 0);
}

/** The single apps every active rule shields, once each (iPhone's cap counts these). */
export function shieldedApps(c: RulesCore): string[] {
  return union(
    mainList(c),
    ...c.appLimits.filter((l) => l.enabled).map((l) => l.apps),
    ...c.lockTimes.filter((l) => l.enabled && l.apps !== 'main' && l.apps !== 'all').map((l) => l.apps as Selection),
  ).apps.filter((a) => !c.allowed.apps.includes(a));
}

/**
 * iPhone reportedly shields nothing past about 50 single apps, and the cap may be shared by every
 * list. Whole categories (Social, Games) don't count towards it.
 */
export function appCapProblem(c: RulesCore, cap: number, os: string): string | null {
  if (os !== 'ios') return null;
  const n = shieldedApps(c).length;
  return n > cap
    ? `Your rules pick ${n} single apps; iPhone may block none of them past ${cap}. Pick whole categories, like Social or Games, instead of single apps.`
    : null;
}

/** A new category's id: unique and stable. */
export function newCategoryId(c: RulesCore): string {
  let n = c.categories.length + 1;
  while (c.categories.some((x) => x.id === `cat-${n}`)) n++;
  return `cat-${n}`;
}

export const emptyCategory = (id: string, name: string): AppCategory => ({ id, name, apps: EMPTY });
