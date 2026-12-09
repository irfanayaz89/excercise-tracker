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
 * Other categories that share items with this one, and how many. On iPhone this is a floor, not a
 * count: tokens are opaque, the same app picked twice can come back as a different token (seen on
 * iOS 27.2), and an app inside a whole category (Social) never matches a single-app pick. A match
 * is real; a miss proves nothing.
 */
export function overlapsOf(c: RulesCore, cat: AppCategory): { id: string; name: string; count: number }[] {
  return c.categories
    .filter((x) => x.id !== cat.id)
    .map((x) => ({ id: x.id, name: x.name, count: size(shared(cat.apps, x.apps)) }))
    .filter((x) => x.count > 0);
}

/**
 * What the category editor says about sharing: one line per category with shared items, then the
 * overlap rule. On iPhone the counts are "at least", and the rule shows whenever there are other
 * categories, since sharing there can't always be seen.
 */
export function overlapNotes(
  os: string,
  overlaps: { name: string; count: number }[],
  otherCategories: number,
): { lines: string[]; rule: string | null } {
  const ios = os === 'ios';
  const lines = overlaps.map(
    (o) => `Shares ${ios ? 'at least ' : ''}${o.count} ${o.count === 1 ? 'item' : 'items'} with ${o.name}.`,
  );
  const show = overlaps.length > 0 || (ios && otherCategories > 0);
  if (!show) return { lines, rule: null };
  const rule = 'An app is blocked if any category or rule blocks it, even if another category doesn’t. Only Always allowed opens it.';
  return {
    lines,
    rule: ios
      ? `${rule} iPhone doesn’t always recognise the same app picked twice, or an app inside a whole category like Social, so your categories may share more than shown.`
      : rule,
  };
}

/**
 * iPhone only: an always-allowed app inside a whole category (Social) stays open but still uses up a
 * time limit that counts that category. iOS doesn't say which apps a category holds, so the phone
 * can take allowed single apps out of a limit's count, not apps reached through a category. Says so
 * when it can matter: something is allowed and a time limit counts a whole category.
 */
export function allowedStillCountsNote(c: RulesCore, os: string): string | null {
  if (os !== 'ios' || size(c.allowed) === 0) return null;
  const main = c.dailyLimitMin !== null && mainList(c).categories.length > 0;
  const limits = c.appLimits.some((l) => l.enabled && l.dailyMin !== null && l.apps.categories.length > 0);
  return main || limits
    ? 'On iPhone, an always-allowed app inside a whole category (like Social) stays open but still uses up that category’s time limit: iPhone doesn’t say which apps a category holds.'
    : null;
}

/** The single apps every active rule shields, once each (iPhone's cap counts these). */
export function shieldedApps(c: RulesCore): string[] {
  return union(
    mainList(c),
    ...c.appLimits.filter((l) => l.enabled).map((l) => l.apps),
    ...c.lockTimes.filter((l) => l.enabled && l.apps !== 'main' && l.apps !== 'all').map((l) => l.apps as Selection),
  ).apps.filter((a) => !c.allowed.apps.includes(a));
}

/** The websites every active rule shields, once each: iPhone caps these like single apps. */
export function shieldedSites(c: RulesCore): string[] {
  return union(
    mainList(c),
    ...c.appLimits.filter((l) => l.enabled).map((l) => l.apps),
    ...c.lockTimes.filter((l) => l.enabled && l.apps !== 'main' && l.apps !== 'all').map((l) => l.apps as Selection),
  ).domains.filter((d) => !c.allowed.domains.includes(d));
}

/**
 * iPhone reportedly shields nothing past about 50 single apps, and the cap may be shared by every
 * list. Whole categories (Social, Games) don't count towards it. Websites have the same cap.
 */
export function appCapProblem(c: RulesCore, cap: number, os: string): string | null {
  if (os !== 'ios') return null;
  const n = shieldedApps(c).length;
  if (n > cap)
    return `Your rules pick ${n} single apps; iPhone may block none of them past ${cap}. Pick whole categories, like Social or Games, instead of single apps.`;
  const sites = shieldedSites(c).length;
  return sites > cap
    ? `Your rules pick ${sites} websites; iPhone may block none of them past ${cap}. Pick fewer, or block the browser app instead.`
    : null;
}

/**
 * iPhone only: the same app picked in Always allowed and in a category or limit can come back as two
 * different codes, and then the direct pick wins and the app stays blocked. Taking it out of the
 * other lists is the only sure way.
 */
export const ALLOWED_DRIFT_NOTE =
  'If an app here is also picked one by one in a category, limit or the blocked list, take it out there too: iPhone can’t always tell it’s the same app.';

/** A new category's id: unique and stable. */
export function newCategoryId(c: RulesCore): string {
  let n = c.categories.length + 1;
  while (c.categories.some((x) => x.id === `cat-${n}`)) n++;
  return `cat-${n}`;
}

export const emptyCategory = (id: string, name: string): AppCategory => ({ id, name, apps: EMPTY });
