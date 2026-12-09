/// <reference types="jest" />
import { refreshRules, swapTokens, tokensIn } from '../tokens';

const sel = (apps: string[], categories: string[] = [], domains: string[] = []) => ({ apps, categories, domains });

const rules = {
  blocked: sel(['a', 'b'], ['social'], ['site']),
  allowed: sel(['c']),
  categories: [{ id: 'cat-1', name: 'Chat', apps: sel(['b', 'c']) }],
  lockTimes: [{ id: 'l1', apps: 'main' }, { id: 'l2', apps: sel(['d']) }],
  pending: { effectiveAt: 1, next: { blocked: sel(['a']) } },
  dailyLimitMin: 60,
};

describe('iPhone app codes', () => {
  it('finds every code in the rules once, by kind, including a waiting change', () => {
    expect(tokensIn(rules)).toEqual({ apps: ['a', 'b', 'c', 'd'], categories: ['social'], domains: ['site'] });
  });

  it('swaps old codes for new ones everywhere and leaves everything else as it was', () => {
    const out = swapTokens(rules, { a: 'A', c: 'C', social: 'SOCIAL' });
    expect(out.blocked).toEqual(sel(['A', 'b'], ['SOCIAL'], ['site']));
    expect(out.allowed).toEqual(sel(['C']));
    expect(out.categories[0].apps).toEqual(sel(['b', 'C']));
    expect(out.lockTimes).toEqual([{ id: 'l1', apps: 'main' }, { id: 'l2', apps: sel(['d']) }]);
    expect(out.pending.next.blocked).toEqual(sel(['A']));
    expect(out.dailyLimitMin).toBe(60);
    // The original is untouched.
    expect(rules.blocked.apps).toEqual(['a', 'b']);
  });

  it('two old codes that become one new code leave the list with it once', () => {
    expect(swapTokens(sel(['a', 'b']), { a: 'x', b: 'x' })).toEqual(sel(['x']));
  });

  it('a refresh counts only when the phone gave back new codes', () => {
    expect(refreshRules(rules, () => ({ a: 'A' }))?.blocked.apps).toEqual(['A', 'b']);
    expect(refreshRules(rules, () => ({}))).toBeNull();
    expect(
      refreshRules(rules, () => {
        throw new Error('older iOS');
      }),
    ).toBeNull();
    expect(refreshRules(rules, undefined)).toBeNull();
    // Nothing picked: nothing to refresh.
    expect(refreshRules({ blocked: sel([]) }, () => ({ a: 'A' }))).toBeNull();
  });
});
