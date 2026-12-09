# Trueline

**Every rep, counted. Scroll less, earn it back.**

Trueline is an Expo (React Native) app that watches you through the phone camera, counts
bodyweight exercises and checks your form, and can block the apps that eat your day until you
earn time back with verified exercise. Everything runs on the phone: no account, no server, and
no video is ever saved or sent.

New to the code? [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) walks from a camera frame to a
counted rep, file by file.

## Contents

- [What it does](#what-it-does)
- [The app, tab by tab](#the-app-tab-by-tab)
- [How a set works](#how-a-set-works)
- [Exercises](#exercises)
- [Levels](#levels)
- [Real-person check](#real-person-check)
- [Screen time: earn your scroll](#screen-time-earn-your-scroll)
- [Skills](#skills)
- [Ghost race and replay](#ghost-race-and-replay)
- [Proof cards and proof photos](#proof-cards-and-proof-photos)
- [Goals, calories and stats](#goals-calories-and-stats)
- [Privacy](#privacy)
- [Stack](#stack)
- [Project layout](#project-layout)
- [Running and building](#running-and-building)
- [Testing](#testing)
- [Docs](#docs)
- [Known gaps](#known-gaps)

## What it does

| | |
| --- | --- |
| **Counts and checks** | Push-ups, pull-ups, crunches, plank, side plank, and (opt-in) backflips. Reps are graded; planks only time good form. |
| **Real-person check** | A video on a screen in front of the camera doesn't count. |
| **Screen time** | Block apps, set daily limits and lock times; exercise opens time back, and the blocked screen shows the price ("10 push-ups for 1 h"). iPhone and Android. |
| **Skills** | A skill tree of camera-checked milestones; each skill makes its exercises earn a little more screen time. |
| **Ghost race** | Race your best set at each level. Heard and seen from the floor during the set, replayed as stick figures after it. |
| **Proof cards** | Share a set as an image that only claims what the camera checked. Optional proof photos, face blurred by default. |
| **Goals and stats** | A fitness goal with calories, weekly charts, personal bests and screen time history. |

## The app, tab by tab

- **Today**: today's work, the goal, screen time left, and what to do next.
- **Train**: one card per exercise (each opens its screen: this week, best, setup, level,
  target, how to do it, history), the skill tree, and recent sets.
- **Stats**: active days, best run, sets, calories and plank time; by exercise, highlights,
  and screen time used against earned, day by day.
- **Focus**: screen time: what's blocked, time left today, earned time, lock times, unlocks.
- **Settings** (from any tab): your set, camera, coaching, backflips, planks, theme, your data.

**First launch** asks a few questions, one per screen with Back and Skip: phone time and how it
leaves you, your body details, a plan tier (Gentle, Steady or Committed), a quick safety check
(back, neck, wrist, pregnancy, recent injury: it only adds "Take care" notes and stays on the
phone), a goal, the plan in plain words, then camera and screen time access. Everything can be
changed later in Settings.

**Themes**: Graphite (the default for new installs, in dark mode), Lavender, Sage and Amber, each
in light and dark, or following the phone. The workout screen always uses its own dark colours,
since it's read from the floor.

## How a set works

1. **Pick the exercise** on Train. Each exercise's screen has **How to do it**: an animated
   figure as the camera sees it, a top-down map of where the phone goes, and the steps. In
   Guided mode the step-by-step guide comes before every set (and before anyone's first set of
   an exercise).
2. **Place the phone.** Landscape (1.5–2 m away) or portrait (2.5–3 m), standing on the floor,
   side-on unless the exercise is filmed facing you. A spirit-level vial waits until the phone
   is level and still; with no motion sensor there's a "Phone is set" button instead.
   - **Landscape needs Rotation Lock off** (Auto-rotate on, on Android), or the picture can reach
     the tracker upside down. Start asks first, and a flipped picture never counts: if the body
     shows upside down, the set won't start.
3. **Body check.** The body must be in frame, in a valid start position held for a moment
   (0.5–1.2 s by level), which also calibrates the set. An on-screen guide shows a target zone, a
   box around the body, and a glowing edge with an instruction wherever the body is cut off.
4. **Count or time.** The voice coach says cues and the count; banners show the same in words.
   Standing up, losing tracking, the phone being knocked or the app going to the background
   pauses the set and keeps the count; get back into position to carry on.
5. **Summary.** The count or time, clean and flagged reps, what to work on next time, screen
   time earned, new skills, the ghost race, personal bests, **Count wrong? Fix it**, a proof
   card, and the replay. Every real set is saved to history; demo sets never are.

**Workout Focus** (on an exercise's screen): keep your blocked apps closed during the set, or for
15 to 60 minutes.

## Exercises

Exercises are defined in one registry (`src/engine/exercises.ts`), so adding one starts there.

| Exercise | What counts | Camera |
| --- | --- | --- |
| **Push-ups** | Elbow from lockout to depth and back; graded for hip sag, pike, rushing and head | Side-on, or facing the phone |
| **Pull-ups** | Chin over the bar from a dead hang; flags swinging, uneven shoulders and dropping | Facing the bar, upright, 2–2.5 m |
| **Crunches** | Shoulders lifting past a line from your own rest angle and back down | Side-on |
| **Plank** | Time in good form only (high or forearm plank, detected) | Side-on, or facing the phone |
| **Side plank** | Each side timed on its own, compared left and right | Facing the phone |
| **Backflips** (opt-in) | A landed flip; clean when upright, feet together, nothing else touching down | Back camera, portrait, 3–5 m, 60 fps |

**Push-ups.** A rep counts when the elbow goes from lockout (>155°, or the arm you started with
if that was less straight) to depth (<95°, confirmed by the shoulders dropping) and back. Faulty
reps still count but are flagged; partial reps aren't counted and get a cue. Form is judged on a
rep's typical frames, not its single worst one.

**Pull-ups.** The bar is learned from your hands in a still, straight-armed hang. Turning back
before the bar, pulling again without a dead hang, kipping (strict levels), or being stuck halfway
don't count. Swinging, one shoulder high and dropping from the bar count but are flagged.

**Crunches.** Lift is the hip→shoulder angle measured from your own resting angle. Counting lines
by level: Hard 22°, Medium 18°, Easy 15° above rest. Half crunches, pulsing at the top and holding
over 10 s don't count; sitting all the way up, feet lifting and rushing are flagged.

**Plank.** The clock runs only while the body stays in one line. Drifting hips get a warning
first; a fault has to last a short grace period before the clock stops, and good form has to hold
for 0.5 s before it runs again. The voice calls the time every 15 s and counts down the last 5 s.
**Test mode** (Settings → Planks) ends the hold at the first real form break, for max-hold tests.

**Side plank.** The side on the floor is the one whose shoulder is lower. The clock stops for hips
dropping or rising, rolling forward or back, the elbow drifting from under the shoulder, a bending
arm or soft knees. With a target it's per side: "Time. Switch sides", then the other side.

**Side-on or facing the phone.** Push-ups and the plank can be filmed facing the phone (easier to
set up). Head-on, everything is measured across the picture in shoulder widths; the hip line
can't be seen, so hip sag and pike are checked side-on only, and front-view holds don't unlock
plank skills.

**Backflips** are for experienced athletes only and off by default: Settings → Backflips, then a
safety screen (18+, can already land one, soft surface and a spotter, stop when tired, at your
own risk). Never offered to anyone who listed a heart, back or neck problem, a pregnancy or an
injury. A clean flip earns as much as 10 push-ups, and only 5 flips a day earn anything. They
never race a ghost, never get a proof card, and never set the blocked screen's price.
**Screen test** counts flips from a video on a TV, and never earns. Why these limits:
[docs/BACKFLIP_STORE_REVIEW.md](docs/BACKFLIP_STORE_REVIEW.md).

## Levels

Picked during setup, on an exercise's screen, or in Settings. Presets live in
`src/engine/difficulty.ts`; Hard is the default config in `src/engine/config.ts`.

| | Easy | Medium | Hard |
| --- | --- | --- | --- |
| In view | Arms, shoulders, hips (feet optional) | Whole body | Whole body |
| Phone level | ±12° tilt, 35° lean, skippable | ±8°, 25°, skippable | ±5°, 20° |
| Start hold | 0.5 s | 0.9 s | 1.2 s |
| Push-up depth / lockout | elbow < 110° / > 145° | < 100° / > 150° | < 95° / > 155° |
| Push-up form flags | none (count only) | hips, rushed | hips, rushed, head |
| Plank body line | ≥ 145° | ≥ 155° | ≥ 165° |
| Plank hip sag / pike limit (torso lengths) | 0.20 / 0.25 | 0.14 / 0.18 | 0.10 / 0.12 |
| Plank grace before the clock stops | 2 s | 1.5 s | 1 s |
| Knees | knee push-ups and planks fine | straight (unless "Allow knees down") | straight |

Easy counts without form checks, so Easy sets never unlock skills and say so on a proof card.

## Real-person check

A video of someone exercising, shown on a screen in front of the camera, must not count.
**Settings → Camera → Real-person check** (on by default) runs two independent checks:

- **Depth (iPhone):** a depth-capable camera reads depth at the body and behind it. A real body
  stands out from what's behind it and has a human size; a person on a TV is flat with their
  surroundings, and one on a phone screen is a few centimetres tall.
- **Handheld screen (every phone):** with the phone itself still, a real person's hands and feet
  stay planted; a screen held up to the camera shakes them all together.

Only clear evidence over about 3 s gives a verdict. When it fires, the set pauses ("Real person
needed"), reps or plank time from the suspicious seconds are taken back, and the set waits until
there's been no sign of a screen for 2 s. Limit: a large screen on a stand, on a phone without
depth, can still get past it.

## Screen time: earn your scroll

Block the apps that eat your day and open them again with exercise. Full design:
[docs/SCREEN_TIME_PLAN.md](docs/SCREEN_TIME_PLAN.md).

- **Blocked apps** and **always allowed** apps (Apple's own picker on iPhone, so Trueline only
  sees opaque tokens; Trueline's own list on Android). Websites too, on iPhone.
- **Daily limit**: after it, the apps open only with earned time.
- **Lock times** (such as Sleep 22:00–07:00): the apps don't open at all. Each can use its own app
  list and allow earned time or not; "Skip next" skips one.
- **Earning**: once the daily limit is used, exercise opens an hour at a time, each hour twice the
  work of the one before: 10 push-ups, then 20, 40, 80 (25 crunches, 4 pull-ups or a 60 s plank
  count the same as 10 push-ups). Work carries over between sets until midnight; flagged reps
  count half; demo sets never count; up to 4 h a day. Gentle starts lower and Committed higher.
  Skills add up to 20% more per rep.
- **The price on the blocked screen**: "To open Instagram: 10 push-ups for 1 h", and a "Do 10
  push-ups" button, in the exercise you picked on Train (with your skill boost). It updates after
  every set. The **Earn** screen it opens leads with the same price and one Start button.
- **Adapt to my patterns** (on by default): the last two weeks move the first hour's price up or
  down a step, and each change says why. See [docs/ADAPTIVE_STRICTNESS.md](docs/ADAPTIVE_STRICTNESS.md).
- **Strictness**: Nudge, Standard (easing waits until midnight, one 10-minute emergency unlock a
  day) or Strict (1–30 days, no unlocks).
- **App limits**, **Everything except** (block all but the always-allowed apps), **Pause before
  opening**, a printable **Key lock** (apps stay locked until you scan it), **Hide notifications**
  (Android), a **home screen widget**, and **history** of time in focus and of any time
  protection was off.

How it's built: the TypeScript engine in `src/screentime/` decides everything and is tested in
Node. The app hands the phone a plan (`plan.ts`) on every open, rule change and set, and reads back
what happened while it was closed (`store.ts`). The native side only applies it:

| | iPhone | Android |
| --- | --- | --- |
| Module | `modules/screen-time/ios` (FamilyControls, ManagedSettings, DeviceActivity) | `modules/screen-time/android` (usage access + foreground service) |
| Blocking | Apple's shield, applied by the monitor extension (`targets/st-monitor`) | `BlockService` checks the app in front and shows `BlockActivity` |
| Blocked screen | `targets/st-shield-config` (text), `targets/st-shield-action` (buttons) | `BlockActivity` |
| Widget | `targets/st-widget` | `STWidget` |
| Needs | iOS 17.4+, a **paid** Apple Developer team, a build with `SCREEN_TIME=1` | Android 10+, Usage access, Display over other apps |

## Skills

A skill tree of milestones the camera itself checks, in four paths: **Push**, **Pull**, **Core**
and **Flip**. For example "10 in a row", "Hard 20", "1-minute plank", "Side plank, both sides".
Each skill makes its path's exercises earn 5% more screen time, up to 20%. Flip skills are badges
only.

Only real, saved sets whose form the camera checked can unlock a skill: never a demo, a screen
test, Easy, a set with knees allowed, a front-view plank, or a count fixed by hand. Code:
`src/features/skills/`, screen: `src/app/skills.tsx`.

## Ghost race and replay

Your best set of each exercise at each level (Easy, Medium, Hard) becomes your **ghost**. Every
exercise races (reps, or time in good form for planks) except backflips.

**During the set** the phone is 1.5–3 m away, so the race is heard and seen, not read:

- The voice says it at the moments that matter: "Racing your best: 20 push-ups", "Your ghost is
  2 ahead", "Level with your ghost", "Your ghost stopped at 20. 3 to beat", and "New best!" with
  a banner and a tap. Race lines follow a counted rep, so the next rep number never cuts them off.
- The screen edge glows green while you're ahead, amber while clearly behind.
- One line under the big count: "Ghost 14 · 2 behind".
- The ghost runs on active time, so it pauses when you pause.

**After the set**, **Watch the race** replays you against the ghost as stick figures: side by side
or overlaid, play, pause, 1× or 2×, a scrub bar with a tick per rep (flagged reps in amber), and
where the race was won or lost ("You fell behind at rep 7", "Rep 7 cost the most").

Fixing a set's count by hand, or deleting it, drops the ghost it made. **Settings → Coaching →
Ghost race** turns it off; **Forget my ghosts** starts fresh. A ghost is about 150 KB of body
points, never video. Code: `src/features/ghost/`, `src/app/replay.tsx`.

## Proof cards and proof photos

**Share proof card** on a set's summary makes an image of the set: the count, the rep tally, a
stick figure from the best moment, and only what the camera can stand behind, caveats included:

- "Counted by the camera, rep by rep", "Form checked on Medium", "Real-person check on".
- Caveats stated plainly: a count fixed by hand ("the camera counted 20"), Easy (no form checks),
  knees allowed, the real-person check off or tripped.
- **Verified set** only when nothing weakens it.
- Never for demo sets, screen tests or backflips.

**Proof photos** (Settings → Camera, off by default) keep one photo of each set, taken at its best
moment: the cleanest, best-scored rep at its peak (the deepest push-up, the chin highest over the
bar, a crunch's top lift; a plank's straightest moment), in a sharp frame with most of the body in
view. On the proof card you choose **Stick figure** (default) or **Photo**, and **Blur my face** is
on by default (if no face is found, the whole photo is blurred). A photo stays on the phone, is
deleted after a day or with its set, and only leaves the phone if you share the card. Code:
`src/features/proof/`, `src/app/proof/[id].tsx`; the frame is saved by the pose module's
`snapshot()`.

## Goals, calories and stats

- **Goal**: set one and Trueline works out the calories, a target date and how far along you are
  (or choose to stay active instead of a weight goal). How calories are worked out, with sources
  and how far off they can be, is on its own screen (`src/app/calories.tsx`).
- **Personal bests** on each summary and exercise screen.
- **Stats**: active days, best run, sets, calories, plank time, by exercise, highlights, and screen
  time used against earned, with a day-by-day view.

## Privacy

- All tracking runs on the phone. No video is ever saved or sent.
- Sets, skills, ghosts, your goal, weigh-ins and health answers are stored only on this phone.
  **Settings → Your data → Delete my workout data** removes them.
- Proof photos are opt-in, kept a day, and only leave the phone in a card you share.
- Screen time on iPhone only ever sees Apple's opaque app tokens.

## Stack

| Layer | Choice |
| --- | --- |
| App | Expo SDK 58 (React Native 0.88, New Architecture), dev builds, Expo Router |
| Camera | `react-native-vision-camera` v5 frame outputs (RGB, 720p, 30 fps; 60 fps for backflips); depth output + synchronizer on iPhone |
| Pose model | MediaPipe Pose Landmarker (Full, Lite fallback), 33 landmarks |
| Native bridge | Our Nitro module `modules/pose-landmarker` (Swift + Kotlin): `detect()` and `snapshot()` |
| Logic | Pure TypeScript engine in `src/engine` and `src/screentime` (no RN imports, Jest-tested) |
| Drawing | Skia (live skeleton overlay), react-native-svg (figures, diagrams) |
| Feedback | `expo-speech` voice coach, haptics |
| Storage | `expo-sqlite` (history), `expo-sqlite/kv-store` (settings, skills, ghosts, screen time), `expo-file-system` (proof photos, recordings) |

## Project layout

```
src/app/                   routes (Expo Router): (tabs)/ Today, Train, Stats, Focus; session,
                           summary/[id], proof/[id], replay, skills, earn, guide, settings,
                           welcome (first launch), screen-time/ (setup, locks, limits, key)
src/engine/                session state machine, gates, rep counters (push-up, pull-up, crunch,
                           backflip), plank hold timer, real-person check, filters, recording
src/camera/                VisionCamera frames → native model → pose samples; depth; proof photo grab
src/session/               session controller hook, voice coach, copy, per-set config
src/features/              screens' building blocks: session HUD, exercise how-tos, skills, ghost
                           race, proof cards and photos, screen time cards, stats, today, energy
src/screentime/            screen time rules engine, earning ladder, plan for the phone, saved state
src/storage/               history (SQLite), settings, profile
src/ui/                    design tokens, themes and components
modules/pose-landmarker/   Nitro module: TS spec, Swift, Kotlin, models/ (downloaded)
modules/screen-time/       Expo module: Swift (STShared.swift is shared with the extensions), Kotlin
targets/                   iPhone Screen Time extensions (monitor, blocked screen, buttons, widget)
app.config.js              adds the Screen Time entitlements and extensions when SCREEN_TIME=1
fixtures/recordings/       real recorded sets used as regression tests
scripts/                   fetch-models.mjs (pose models), diag-server.mjs (live diagnostics)
```

`ios/` and `android/` are generated (Continuous Native Generation): never edit them by hand;
change `app.json`, `app.config.js` or a config plugin instead.

## Running and building

```bash
npm install                 # also downloads the pose models (~15 MB)
npx expo run:ios            # or: npx expo run:android  (a development build: Expo Go can't run this app)
npx expo start --dev-client # Metro, for an installed development build
```

Use `npx expo install <package>` to add dependencies (it picks SDK-compatible versions).

**Native code changes need a new development build** on the phone: the pose module
(`snapshot()` for proof photos), the screen time module and extensions (the blocked screen's
price). After editing `modules/pose-landmarker/src/PoseLandmarker.nitro.ts`, run
`npm run codegen` and rebuild.

**Screen time on iPhone.** Apple only lets a **paid** Apple Developer Program team sign the
Family Controls capability, even for debug builds on your own phone. So it's opt-in:

```bash
SCREEN_TIME=1 npx expo prebuild --clean --platform ios
SCREEN_TIME=1 npx expo run:ios --device
```

- Without `SCREEN_TIME=1` the app builds as before and hides blocking on iPhone ("This version of
  Trueline can't block apps").
- With a free Personal team, build for the **iOS Simulator** instead. It runs the permission
  prompt, Apple's picker, setup and every screen, but doesn't block apps or show shields, and can
  show "Screen Time didn't answer in time" (a Simulator limitation; it retries).
- Before building to a real iPhone on a free team, regenerate without it:
  `npx expo prebuild --clean --platform ios`.
- If `pod install` fails with an encoding error, run it with `LANG=en_US.UTF-8`.
- For TestFlight and the App Store, the account holder must request Family Controls
  (Distribution) for the app and its three extensions (draft request in the plan, §14).

**Android** needs nothing extra for screen time. A debug APK for one ABI:
`cd android && ./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a`.

**Demo sets.** On a simulator, the live screen can be driven by a synthetic body through the real
engine: Train → an exercise → Preview a demo set (dev builds), or a link:
`trueline:///session?demo=<basic|nofeet|standup|lost|swap|knocked|shake|tv|faults>&ex=<exercise>&level=<easy|medium|hard>&view=<side|front>`.
Demo sets are never saved, never earn and never become a ghost.

**Live diagnostics** (dev builds): run `node scripts/diag-server.mjs` on the Mac serving Metro;
during a set the phone posts one line a second (phase, framing, angles, phone level, reps or hold
state, the real-person check's readings). Release builds never send anything.

## Testing

```bash
npm test                        # Jest: engine, screen time, skills, ghost race, proof cards
npm run typecheck && npm run lint
```

- Every exercise runs at all three levels, both phone orientations, facing either way, with
  misread joints, dropped frames, low fps, dim light, a crooked phone and bodies at every frame
  edge (`edgeMatrix.test.ts`, `matrix.test.ts` and the per-exercise tests).
- Randomised sets: `stress.test.ts`, `crunchStress.test.ts`, `plankStress.test.ts`
  (`STRESS_TRIALS=400 npx jest stress plankStress` for more).
- Tests build bodies in 3D and photograph them with a virtual phone camera
  (`src/engine/testing/synth3d.ts`), so side and front tests describe the same movements.
- Real recorded sets replay through the engine on every run: turn on **Settings → Record sets for
  tuning**, add the hand-counted `expected` block and drop the file in `fixtures/recordings/`
  (see `fixtures/recordings/README.md`). All thresholds live in `src/engine/config.ts`.

## Docs

| | |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it runs, from a camera frame to a counted rep |
| [SCREEN_TIME_PLAN.md](docs/SCREEN_TIME_PLAN.md) | Screen time design, platforms and entitlements |
| [ADAPTIVE_STRICTNESS.md](docs/ADAPTIVE_STRICTNESS.md) | How the earning price adapts to your patterns |
| [BACKFLIP_STORE_REVIEW.md](docs/BACKFLIP_STORE_REVIEW.md) | Backflips and App Store / Play review |
| [DESIGN_MOVE_AND_STILL.md](docs/DESIGN_MOVE_AND_STILL.md) | The visual design: Move (workouts) and Still (focus) |

## Known gaps

To check on a real phone (the logic is tested with synthetic bodies; these need hardware):

- **Proof photos**: the photo's orientation and mirroring, that it's the best rep's peak, and that
  the face blur covers the face. Built and compiled on both platforms; the Simulator has no camera.
- **Ghost race voice lines**: tested in code; listen for them over the count on a phone.
- **Blocked screen price**: iPhone needs a paid team to show shields at all; Android's block
  screen is compiled but not yet seen on a device with the price.
- Crunches, plank, side plank, pull-ups and the real-person check: real body noise, and whether
  iPhone depth reaches 1.5–3 m clearly (watch `real=…` in the diagnostics line).
- Android converts each frame to a bitmap and rotates it: correct but GC-heavy.
- Thresholds are research starting values; tune them with recordings from real users.
