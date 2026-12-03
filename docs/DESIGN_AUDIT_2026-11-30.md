# Trueline design audit, phase 1 (30 Nov 2026)

What the app looks and moves like today, what makes it read as generic, and where it could be its own thing. No code was changed for this. Screens were checked in the iPhone 17 Pro Simulator (Home, Screen time, a demo push-up set, the set summary, the new intro) and in the source.

## 1. Screen inventory

| Area | Screens (route) | Notes |
|---|---|---|
| First run | Splash (`features/splash`), Intro (`welcome`: hook, phone time, body, how tough, about you, goal, plan, camera, rotation) | Intro also reopens from Settings as "Your goal and plan" |
| Home | `index` | Goal stat, today, Screen time card, 5 exercise tiles, 30/60-day card, recent sets |
| Exercise | `exercise/[id]`, `guide` | Stats, week bars, calories, how-to diagram, Start |
| Workout | `session` | Setup panels (framing, level, gate), live HUD (skeleton, depth gauge, count, tally), pause, finish |
| Completion | `summary/[id]` | Count, tally, kcal, one tip, rep details, rest timer, Another set / Done |
| Calories | `calories` | How calories are worked out |
| Screen time | `screen-time` (main + rules, earning, strictness, history, more panes), `setup`, `apps`, `limit/[id]`, `lock/[id]`, `key`, `scan`, `earn` | The signature feature |
| Outside the app | iOS shield (`targets/st-shield-config`), widget (`st-widget`), Android block screen | Native, styled separately |
| Settings | `settings` | Plus `ErrorScreen` |

States that exist: empty Home ("Nothing yet today", "No sets yet"), camera denied, Screen Time unsupported / access lost / tokens expired, demo sets, paused set. Missing or thin: loading states (none: everything is synchronous), offline (not needed), first day on the Screen time page (shows zeros).

## 2. The current system

- **Tokens** (`src/ui/theme.ts`): pool-tile teal ground `#0C1A1D`, chalk text, one accent (spirit-level yellow `#F3D64B`), semantic green / amber / red. Big Shoulders Display, Archivo, JetBrains Mono. Radii 6 / 10 / 16 / pill. Motion tokens 140 / 220 / 420 ms.
- **The idea behind it is good and under-used.** The theme file says the app is read from the floor two metres away, mid-set: calm low-glare ground, stadium numerals, a spirit-level vial colour, and reps as tally marks. That is a real, ownable concept. Most screens don't express it; they fall back to generic parts.
- **Components:** 70 Buttons, 71 uppercase Labels, 34 Display headlines, 28 Sections, 27 Chips across the screens. One card style (surface fill, 1 px soft border, 16 radius) is used for nearly everything.
- **Motion libraries already installed:** Reanimated 4 + Worklets, Gesture Handler, Skia, react-native-svg, expo-haptics. No new library is needed for anything in later phases.

## 3. What makes it look generic

1. **One card for everything.** Exercise tiles, the Screen time card, the 30/60-day card, plan rows, settings rows and the tier choices are all the same bordered, rounded, dark-teal rectangle. Nothing tells you which block matters most.
2. **A label above every block.** "TODAY", "EXERCISES", "SCREEN TIME", "IN 30 AND 60 DAYS", "RECENT SETS", "NEXT TIME": tracked-out uppercase monospace eyebrows. It is the most common tell of template UI, and here it is on almost every section.
3. **Home is a stack, not a decision.** Goal stat, "Nothing yet today", Screen time card, a 2×2 grid of identical exercise tiles, a projection card, recent sets. The largest type on the screen is an empty state ("Nothing yet today", 40 pt). There is no single next action above the fold.
4. **The signature feature looks like Settings.** The Screen time page is a timeline bar, three numbers in a row, two big buttons, then a list of grey rows. Lock times are drawn in alarm red, so the calmest thing in the product (focus) is coloured as an error. "Work until 17:00" appears twice on Home in the same card.
5. **Traffic-light colour as decoration.** The live skeleton turns green / red, the depth bar green / yellow, lock windows red, reps amber. Green-good / red-bad is the default fitness palette and it fights the one-accent idea in the tokens.
6. **Monospace as a style, not a meaning.** Mono is used for dates, captions, units, "Last 7 days", "Counted reps". It reads as "techy" rather than carrying data.
7. **Link chrome.** Links end in "›" (11 places): "How it's worked out ›", "Rep details ›", "Step-by-step guide ›".
8. **The exercise grid.** Five tiles with a glyph, name, subtitle and "Last 7 days 0". Mostly empty data, same layout five times.

## 4. Weak visual decisions

- **No visible link between moving and earning.** The core loop is "reps become minutes", yet no screen shows reps turning into time. The summary shows reps and kcal; earned minutes are text elsewhere.
- **The live set is the best screen, but its frame is generic:** a rounded dark panel holds the number, and the skeleton colour carries the form feedback alone.
- **The summary is a report, not a moment.** Big number, tally, kcal, a tip card, two buttons. It arrives with no transition.
- **Three typefaces plus mono captions** make secondary text noisy. Archivo body copy does most of the work and has little character.
- **Iconography barely exists** beyond the five exercise glyphs, so screens lean on labels and arrows.

## 5. Animation today

- Motion lives in 9 files: splash, rep-count pop (scale 1.12 then back), banner nudge, depth and line gauges, level vial, alignment guide, skeleton overlay, exercise how-to loop.
- **Reduced motion** is honoured in only 2 of those 9 (splash and the how-to loop).
- **Nothing moves between screens** beyond the default stack slide.
- **Nothing marks progress:** finishing a set, earning minutes, a lock starting or ending, a personal best, a streak. Tally marks appear all at once instead of being drawn.
- **Screen time has no motion at all**, even though "noise going quiet" is the most natural motion idea the product has.
- **Haptics** fire in Home, the summary, number fields and the voice coach, but are not tied to reps or minutes earned.

## 6. Opportunities to differentiate

1. **The line.** The name, the spirit-level vial and the level check already point to one image: a line that is either shaky or true. Effort, focus and progress can all be expressed as a line settling. Nobody else in fitness or screen time owns that.
2. **Tally marks as currency.** Reps are already tallies. Strike-throughs could become the visible unit that turns into minutes, on the summary, on Home and on the blocked-app screen.
3. **Two atmospheres.** Workout (energetic, high contrast, readable at 2 m) and focus (quiet, slow, low contrast) should look and move differently, not share one card system.
4. **One next action on Home**, chosen by time of day and state: "Locked until 17:00, earn 15 min with 10 push-ups", "Sleep lock in 40 min", "Two sets to keep this week".
5. **Completion as a transformation:** the tally being struck through and the minutes arriving, not a stats sheet.
6. **The shield and widget** are the most-seen Trueline screens for a user who is trying to scroll. They should carry the identity, not just text.

## 7. Constraints for the next phases

- **Earlier feedback:** on 24–25 Nov a dark orange/slate redesign was built and rejected ("too dark, colours, fonts, layout"), and the original teal/yellow look was restored. Phase 2 should therefore be mockups only, include at least one light direction, and keep the teal/yellow as one option rather than assume it goes.
- **Readable from the floor:** the live set must stay legible at about 2 m, in landscape and portrait.
- **The native shield** can only set colours, an icon, a title, a subtitle and two buttons. It can't animate.
- **No working logic changes:** rep counting, earning, Screen Time rules and the native modules stay as they are; the redesign is presentation and motion.
- **Reduced motion and large text** have to work everywhere, including the new animations.
