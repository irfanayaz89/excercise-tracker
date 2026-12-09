# Move and Still: the Trueline design (30 Nov 2026)

The redesign that came out of the design audit (`DESIGN_AUDIT_2026-11-30.md`) and the canvas of four directions. C (Stretch: type that moves like a body) and B (Signal: turn the noise down) were merged.

## The idea

Two atmospheres, one line.

- **Move**: effort. Pool-tile teal, chalk, one spirit-level yellow. Numbers in Anybody, wide when you press and narrow when you lower. Used for workouts, always dark, because the set is read from the floor two metres away.
- **Still**: focus and locks. A night ground, quiet type, slow motion. Used for the Focus tab and everything under it.
- **Everywhere else** follows the phone's light or dark setting (Settings › Look › Theme can force one).
- **The line** is the identity: one line, shaky or true. Scrolling shakes it, reps straighten it, a lock or focus lays it level with the yellow bubble breathing in the middle.

## System

| | |
|---|---|
| Tokens | `src/ui/theme.ts`: `color` (this launch's theme), `move`, `still`; roles kept from the first design (`chalk` = main text, `vial` = accent, `vialText` = accent as text) |
| Screen palette | `src/ui/palette.tsx`: `Atmosphere` sets Move or Still for a whole screen; shared pieces read `usePalette()` |
| Type | Anybody (fixed widths cut from the variable font in `assets/fonts`, OFL) for numbers and headings; Archivo for reading and all button labels |
| Shape | Corners 3 / 5 / 8; rounding only on things you press. Groups are ruled rows, not cards |
| Colour meaning | Yellow = earned, or what to do next. Red = real faults and lost protection only. No green |
| Motion | Quick springs for effort, an 8 s breath for focus. Every animation stops under Reduce Motion |

## Navigation

Native tabs (`expo-router/native-tabs`): the system tab bar, Liquid Glass on iOS 26 and later.

- **Today**: time left, the day's minutes as dots, the earn bar, app limits, today's sets, the week as tallies.
- **Train**: goal, exercises, 30/60-day outlook, recent sets.
- **Focus**: Screen time, in Still.

Settings, live sets, summaries, the intro, Screen Time setup and the key screens open above the tabs.

## Motion

| Where | What it means |
|---|---|
| Today, Focus (`TrueLine`) | Shaky in proportion to today's time used; level with the bubble during a lock or focus; plucked straight when a set earns minutes. Moves ~4 s, then holds still |
| Live set (`StretchNumber`) | The rep count squeezes and springs wide on every rep |
| Set complete | Line plucked, "+N min" springs in, a yellow dot per minute arrives, one success haptic |
| Today's dots (`DotBudget`) | Newly earned minutes pop in one by one |

## Review (phase 7)

Checked in the iPhone 17 Pro Simulator in light, dark and the largest accessibility text size.

Fixed in the review:
- Earn screen used a card per exercise: now ruled rows, like Train.
- Orientation tiles broke "Landscape" mid-word at large text: they now wrap.
- The live set's finish button grew past the edge at large text: capped, as the set is read from the floor.
- The Focus tab's selected colour was a muted gold in light mode: Focus now uses the bright yellow.
- Unused font packages (Big Shoulders, JetBrains Mono) and one unused Anybody cut removed.

Known and left:
- The iOS blocked-app shield and the widget can't animate; they keep their current look.
- The set-complete moment needs a real set with Screen Time on (demo sets earn nothing), so it hasn't been seen on a phone.
- `expo-doctor` reports newer Expo patch releases (expo 58.1 and others); to be updated separately.
