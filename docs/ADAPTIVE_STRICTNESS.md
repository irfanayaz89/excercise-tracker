# Adaptive strictness: design

Status: built (`src/screentime/adapt.ts`, tests in `src/screentime/__tests__/adapt.test.ts`). Builds on the earning ladder (an extra hour costs 10 push-ups,
then 20, 40, 80; see `src/screentime/earn.ts`).

## The idea in one line

Trueline watches how you ask for extra time over the last two weeks and moves the price of
the next hour up or down one step, always telling you why, and never touching your free time.

## What it never does

- **Never cuts the daily limit you set.** It only changes what *extra* time costs. Your free
  time is yours.
- **Never changes the price in the middle of an hour you've started.** Work already done
  keeps its value. A late-night surcharge is known in advance and shown before 21:00.
- **Never goes far.** The first hour costs at most one step cheaper and two steps dearer than
  your plan: 5 to 40 push-ups on Steady.
- **Never decides silently.** Every change shows its reason in plain words, on Earn and on
  Focus.
- **Never leaves the phone.** It's a set of simple rules over 14 days of history the app
  already keeps. There is no model and no server, and the app doesn't call it AI.

## What it learns from

All of this is already stored per day (`DayLog`, 14 days):

| Signal | Where it comes from |
|---|---|
| How far up the ladder you went each day | `grants[].pe` (added with the ladder) |
| When you bought extra time (hour of day) | `grants[].at` |
| Emergency unlocks and "1 more minute" | `unlocks[]` |
| Free time used | `usedMin` (15-minute steps on iPhone) |
| Passes through the pause screen | `pauses` |

Two small additions:

- `limitAt`: when the daily limit ran out, from the phone's report (`limitReached` is
  already sent; this stores the time it first turns true).
- `asks[]`: times "Earn time" was tapped on the blocked screen (`openEarn` already arrives;
  this keeps when). This counts wanting more even when you didn't do the set.

## The rules

They're worked out once a day, at midnight (the same place `rollDay` already runs), so prices
stay steady through the day. A learning period applies: no change until there are 7 days of
history.

Each rule moves the **step offset** (`-1` to `+2`). The first hour costs
`firstStepPe × 2^offset`, and the ladder doubles from there as now.

| # | Pattern (last 7 days) | Effect | Shown as |
|---|---|---|---|
| 1 | Bought extra time, or tapped "Earn time" on the blocked screen, on 3+ days | offset +1 | "You leaned on extra time on 4 of the last 7 days, so the first extra hour takes 20 push-ups." |
| 2 | Rule 1 again the following week | offset +2 (the most) | Same, with the new price |
| 3 | Bought extra time between 21:00 and 04:00 on 3+ nights | +1 step **only from 21:00 to 04:00** (on top of the day's price, still within the level's most) | "After 9 pm the first extra hour takes 20: you've bought late-night time on 4 of the last 7 nights." |
| 4 | 3 days in a row without buying extra time | offset back down one step | "3 calm days: the first extra hour is back to 10." |
| 5 | 7 days in a row within your free time | offset −1 for the next day (5 push-ups) | "A week inside your limit: tomorrow's first extra hour takes 5." |
| 6 | Emergency unlocks on 3+ days | No price change; suggest a later Sleep lock end or a lower limit | Card on Focus with "Change" / "Not now" |
| 7 | Limit runs out before 12:00 on 4+ days | No price change; suggest a Morning lock | Card on Focus |
| 8 | Never reached the limit in 14 days | Suggest the most used plus 10 min, in 15-min steps, if that's lower | Card on Focus |

Rules 6–8 only suggest. Nothing changes until you tap. Tightening applies straight away, as
any tightening does today.

## How it fits the strictness levels

| Level | Adaptive pricing | Suggestions |
|---|---|---|
| Nudge | Rewards only (rules 4–5) | Yes |
| Standard | All rules, up to +1 | Yes |
| Strict | All rules, up to +2 | Yes |

**Turning it off** is a setting ("Adapt to my patterns", on by default). Switching it off makes
earning easier, so it waits like any other easing change: until midnight on Standard, 24 h on
Strict. `loosens()` already handles this; the setting joins `RulesCore`.

## On screen

- **Earn:** the price line carries the reason when it isn't the plan's base, for example
  "20 push-ups: +1 h · higher after 9 pm". Tapping it shows the full sentence.
- **Focus:** a "This week" card with one sentence per active rule and any suggestion, with
  "Change" / "Not now" buttons. "Not now" hides that suggestion for 7 days.
- **Set summary:** unchanged ("The next hour takes 20 push-ups").
- **Settings → Screen time → Earning:** the "Adapt to my patterns" switch, and what it does.

## Why these limits (from the research reports)

- Friction works best when there's a way past it: in the one sec trial, being able to dismiss
  was the part that worked. So it's a price, never a wall.
- People who pause or fight a tool "quickly rebound". So steps are small, they decay, and
  calm days are rewarded.
- Earning effects fade as novelty wears off (Milkman). A price that follows real behaviour
  keeps the challenge meaningful without the app getting harsher over time for everyone.
- A plain daily number beats a blended score (Opal went back to showing screen time). So
  each change is said in one sentence, with no score.

## Implementation sketch

- `src/screentime/adapt.ts` (pure, tested):
  `adapt(days: DayLog[], rules, now) → { offset, lateFrom: number | null, reasons: string[], suggestions: Suggestion[] }`.
- Stored in `meta.adapt`, with the day it was computed for. Recomputed in `rollDay`.
- `stepPrice(rules, n, at)` adds the offset, plus the late step when `at` is after `lateFrom`.
- `DayLog` gains `limitAt?` and `asks?` (optional, so old logs load).
- No new Apple schedules: pricing is all in the app, so the 20-schedule budget is untouched.
- Tests: each rule's threshold (2 vs 3 days), the learning period, decay, the +2 / −1
  bounds, the late step starting at 21:00 and not mid-hour, Nudge allowing rewards only,
  turning the switch off waiting like other easing, and old logs without the new fields.

## Decided while building

1. Rewards (rule 5) are in.
2. "Late" is 21:00–04:00 for everyone, not tied to the Sleep lock.
3. Committed learns like the others; its Strict level allows up to +2.
4. A missing day (app not opened) breaks a good week: only days seen count as good.
5. A step's price is fixed when work on it starts, so the late step never changes an hour
   already under way.
