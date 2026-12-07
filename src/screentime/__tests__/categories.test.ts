/// <reference types="jest" />
/**
 * The user's own categories: made once, used by any rule, kept in step, and never a way around a
 * block (an app in a blocked category stays blocked whatever other category it's in).
 */
import { allowedStillCountsNote, appCapProblem, linkCategories, mainList, newCategoryId, overlapNotes, overlapsOf, shieldedApps, union, usesOf } from '../categories';
import { coreOf, loosens, normalizeRules, requestChange } from '../rules';
import type { AppCategory, AppLimit, RulesCore, Selection } from '../types';
import { lock, london, rules, T } from './helpers';

const sel = (apps: string[], categories: string[] = [], domains: string[] = []): Selection => ({ apps, categories, domains });
const social: AppCategory = { id: 'cat-1', name: 'Social', apps: sel(['instagram', 'whatsapp'], ['cat:social']) };
const chat: AppCategory = { id: 'cat-2', name: 'Chat', apps: sel(['whatsapp', 'telegram']) };
const limit = (over: Partial<AppLimit> = {}): AppLimit => ({
  id: 'l1',
  name: 'Evenings',
  apps: sel([]),
  dailyMin: 30,
  opensPerDay: null,
  enabled: true,
  ...over,
});
const base = (over: Partial<RulesCore> = {}): RulesCore =>
  coreOf(rules({ blocked: sel(['tiktok']), categories: [social, chat], blockedCats: [], ...over }));
const NOW = T(london, '2026-12-02 12:00');

describe('the blocked list in force', () => {
  it('is its own apps plus every always-blocked category, once each', () => {
    expect(mainList(base())).toEqual(sel(['tiktok']));
    expect(mainList(base({ blockedCats: ['cat-1', 'cat-2'] }))).toEqual(sel(['tiktok', 'instagram', 'whatsapp', 'telegram'], ['cat:social']));
  });

  it('WhatsApp in a blocked category and an unblocked one is blocked: being in another category never frees it', () => {
    const r = base({ blockedCats: ['cat-1'] });
    expect(mainList(r).apps).toContain('whatsapp');
  });
});

describe('rules that use a category stay in step with it', () => {
  it('a linked limit and lock time get the category’s apps, and its edits', () => {
    const r = linkCategories(base({ appLimits: [limit({ catId: 'cat-2' })], lockTimes: [lock({ id: 'w', catId: 'cat-1', apps: sel([]) })] }));
    expect(r.appLimits[0].apps).toEqual(chat.apps);
    expect(r.lockTimes[0].apps).toEqual(social.apps);
    const edited = linkCategories({ ...r, categories: [social, { ...chat, apps: sel(['signal']) }] });
    expect(edited.appLimits[0].apps).toEqual(sel(['signal']));
  });

  it('deleting a category keeps what the rules had, so nothing is quietly unblocked', () => {
    const r = linkCategories(base({ appLimits: [limit({ catId: 'cat-2' })], blockedCats: ['cat-2'] }));
    const gone = linkCategories({ ...r, categories: [social] });
    expect(gone.appLimits[0]).toMatchObject({ apps: chat.apps });
    expect(gone.appLimits[0].catId).toBeUndefined();
    expect(gone.blockedCats).toEqual([]);
  });

  it('stored rules load their categories and links, and drop junk', () => {
    const r = normalizeRules({
      categories: [social, { id: 'cat-2', name: '  Chat  ', apps: chat.apps }, { id: 'cat-1', name: 'dup' }, { name: 'no id' }, 7],
      blockedCats: ['cat-1', 'cat-9'],
      appLimits: [limit({ catId: 'cat-2' })],
    });
    expect(r.categories.map((c) => c.name)).toEqual(['Social', 'Chat']);
    expect(r.blockedCats).toEqual(['cat-1']);
    expect(r.appLimits[0]).toMatchObject({ catId: 'cat-2', apps: chat.apps });
  });

  it('rules from before categories load with none', () => {
    expect(normalizeRules({ blocked: sel(['a']) })).toMatchObject({ categories: [], blockedCats: [] });
  });
});

describe('easing waits, categories included', () => {
  const prev = base({ blockedCats: ['cat-1'] });

  it('blocking a category, or adding an app to a blocked one, tightens: it applies at once', () => {
    expect(loosens(base(), base({ blockedCats: ['cat-1'] }))).toBe(false);
    expect(loosens(prev, { ...prev, categories: [{ ...social, apps: union(social.apps, sel(['youtube'])) }, chat] })).toBe(false);
  });

  it('unblocking a category, or taking an app out of a blocked one, eases: it waits', () => {
    expect(loosens(prev, base())).toBe(true);
    expect(loosens(prev, { ...prev, categories: [{ ...social, apps: sel(['instagram'], ['cat:social']) }, chat] })).toBe(true);
  });

  it('taking WhatsApp out of Chat changes nothing while Social still blocks it', () => {
    expect(loosens(prev, { ...prev, categories: [social, { ...chat, apps: sel(['telegram']) }] })).toBe(false);
  });

  it('editing a category used by a limit counts like editing the limit', () => {
    const p = linkCategories(base({ appLimits: [limit({ catId: 'cat-2' })] }));
    const fewer = { ...p, categories: [social, { ...chat, apps: sel(['telegram']) }] };
    expect(loosens(p, linkCategories(fewer))).toBe(true);
    // A change is linked before it's compared, so a raw edit is judged the same way.
    expect(requestChange(london, rules({ ...p }), fewer, NOW).result).toBe('scheduled');
  });

  it('Strict refuses taking apps off the blocked list through a category too', () => {
    const strict = rules({ ...prev, strictness: 'strict', strictUntil: T(london, '2026-12-30 00:00') });
    expect(requestChange(london, strict, { ...prev, strictness: 'strict', blockedCats: [] }, NOW)).toMatchObject({
      result: 'refused',
      reason: 'strict-remove-apps',
    });
  });
});

describe('what the categories screen shows', () => {
  it('where a category is used', () => {
    const r = linkCategories(base({ blockedCats: ['cat-1'], appLimits: [limit({ catId: 'cat-1' })], lockTimes: [lock({ name: 'Work', catId: 'cat-1', apps: sel([]) })] }));
    expect(usesOf(r, 'cat-1')).toEqual(['Always blocked', 'Limit: Evenings', 'Lock: Work']);
    expect(usesOf(r, 'cat-2')).toEqual([]);
  });

  it('which other categories share apps with it, and how many', () => {
    expect(overlapsOf(base(), social)).toEqual([{ id: 'cat-2', name: 'Chat', count: 1 }]);
    expect(overlapsOf(base(), { id: 'x', name: 'X', apps: sel(['zoom']) })).toEqual([]);
  });

  it('on Android the shared count is exact, and the rule shows only when something is shared', () => {
    expect(overlapNotes('android', [{ name: 'Chat', count: 1 }], 1)).toEqual({
      lines: ['Shares 1 item with Chat.'],
      rule: expect.stringMatching(/^An app is blocked if any category/),
    });
    expect(overlapNotes('android', [], 3)).toEqual({ lines: [], rule: null });
  });

  it('on iPhone the count is a floor, and the rule shows whenever there are other categories', () => {
    const shared = overlapNotes('ios', [{ name: 'Chat', count: 2 }], 1);
    expect(shared.lines).toEqual(['Shares at least 2 items with Chat.']);
    expect(shared.rule).toMatch(/may share more than shown/);
    // No match found, but iPhone can't promise there's none.
    expect(overlapNotes('ios', [], 2).rule).toMatch(/may share more than shown/);
    // The only category: nothing to share with.
    expect(overlapNotes('ios', [], 0)).toEqual({ lines: [], rule: null });
  });

  it('iPhone warns that an allowed app inside a category still uses up a limit, only when that can happen', () => {
    const allowed = sel(['whatsapp']);
    const withCat = base({ blocked: sel([], ['cat:social']), dailyLimitMin: 60, allowed });
    expect(allowedStillCountsNote(withCat, 'ios')).toMatch(/still uses up that category’s time limit/);
    expect(allowedStillCountsNote(withCat, 'android')).toBeNull();
    // Nothing allowed, no daily limit, or only single apps counted: nothing to say.
    expect(allowedStillCountsNote({ ...withCat, allowed: sel([]) }, 'ios')).toBeNull();
    expect(allowedStillCountsNote({ ...withCat, dailyLimitMin: null }, 'ios')).toBeNull();
    expect(allowedStillCountsNote(base({ blocked: sel(['insta']), dailyLimitMin: 60, allowed }), 'ios')).toBeNull();
    // A per-app limit on a whole category counts too, while it's on.
    const lim = base({ allowed, dailyLimitMin: null, appLimits: [limit({ apps: sel([], ['cat:games']) })] });
    expect(allowedStillCountsNote(lim, 'ios')).not.toBeNull();
    expect(allowedStillCountsNote({ ...lim, appLimits: [limit({ apps: sel([], ['cat:games']), enabled: false })] }, 'ios')).toBeNull();
  });

  it('new ids never clash', () => {
    expect(newCategoryId(base())).toBe('cat-3');
    expect(newCategoryId(base({ categories: [{ ...social, id: 'cat-2' }] }))).toBe('cat-3');
  });
});

describe('iPhone’s website cap, across every rule', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => `site${i}.com`);

  it('counts websites once across lists, leaves out allowed ones, and says so only on iPhone', () => {
    const over = base({ blocked: sel([], [], many(40)), appLimits: [limit({ apps: sel([], [], many(51).slice(30)) })] });
    expect(appCapProblem(over, 50, 'ios')).toMatch(/51 websites/);
    expect(appCapProblem(over, 50, 'android')).toBeNull();
    // Allowing one of them brings it back under.
    expect(appCapProblem({ ...over, allowed: sel([], [], ['site0.com']) }, 50, 'ios')).toBeNull();
  });
});

describe('iPhone’s 50-app cap, across every rule', () => {
  const many = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}${i}`);

  it('counts single apps once across the blocked list, limits and own-list lock times; categories and allowed apps don’t count', () => {
    const r = linkCategories(
      base({
        blocked: sel(many(30, 'a')),
        blockedCats: ['cat-1'],
        appLimits: [limit({ apps: sel([...many(10, 'a'), ...many(5, 'b')]) })],
        lockTimes: [lock({ apps: sel(many(5, 'c')) })],
        allowed: sel(['instagram']),
      }),
    );
    // 30 a + whatsapp + 5 b + 5 c (instagram is always allowed; the 10 a's were already counted).
    expect(shieldedApps(r)).toHaveLength(41);
    expect(appCapProblem(r, 50, 'ios')).toBeNull();
    const over = { ...r, blocked: sel(many(45, 'a')) };
    expect(appCapProblem(over, 50, 'ios')).toContain('56 single apps');
    expect(appCapProblem(over, 50, 'android')).toBeNull();
  });
});
