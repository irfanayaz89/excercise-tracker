# Backflips and app store review

Backflips are the one exercise in Trueline that can seriously hurt someone. Both stores turn away apps
that push people into risky activities:

- **Apple, App Review Guideline 1.4.5**: apps shouldn't urge people into activities or challenges that
  risk physical harm. Under 1.4 (Physical Harm), Apple can reject an app that risks physical harm.
- **Google Play, Violence policy**: no apps that promote dangerous activities where serious injury may
  result. Apps that appeal to children may not encourage harmful or dangerous activities.
- **Apple 2.3.1**: no hidden features. The backflip option has to be shown to the reviewer, not
  switched on after review.

Counting backflips is fine. What gets an app flagged is paying people to try them. Trueline does give
a landed flip real value (it earns as much as 10 push-ups, so one opens the first hour on the usual
plan), which raises the review risk; the rest of the safeguards below are what keep it defensible,
and the reward is the first thing to lower if a reviewer objects.

## What the app does

| Safeguard | Where |
| --- | --- |
| Off by default. Only offered after Settings → Backflips and a safety screen. | `src/app/settings.tsx`, `src/app/backflip-safety.tsx` |
| The safety screen needs every line ticked: 18 or older, can already land a standing backflip, soft surface with a spotter, will stop when tired, flips at own risk. | `src/app/backflip-safety.tsx` |
| A check confirmed before the 18+ line was added (version 1) is cleared, and has to be confirmed again. | `BACKFLIP_SAFETY_VERSION` in `src/storage/settings.ts` |
| Never offered to anyone who listed a heart, back or neck problem, a pregnancy or an injury. Adding one later turns backflips off. | `BACKFLIP_BLOCKERS` in `src/storage/settings.ts` |
| A clean flip earns as much as 10 push-ups at the plan's own rate (one opens the first hour on Steady; Committed needs two). No bonus hour, no unblock-all. | `FLIP_PUSHUPS` in `src/screentime/rules.ts` |
| Only 5 flips a day earn screen time; more are counted but earn nothing, and the set summary says so. | `FLIPS_EARNING_PER_DAY` in `src/screentime/earn.ts` |
| The only extra is a badge (days a flip was landed). It's just for show and opens no screen time. | `creditFlipBadge` in `src/screentime/store.ts` |
| No streaks, reminders or notifications for flips. Backflips don't appear in onboarding or any exercise picker until turned on. | `offeredExercises` in `src/engine/exercises.ts` |
| Screen test: count flips from a video on a TV. Those sets never earn. | Settings → Backflips → Screen test |

## Store listing

- Leave backflips out of screenshots, the app preview video, the description, keywords and ads.
- Don't call it a challenge or a dare anywhere, in the app or outside it.
- Don't make the whole app 18+ for this: the 18+ gate is on the feature, inside the app.
- Answer the age rating questions (App Store Connect and the Play Console content rating) honestly. Do
  not list the app in the Kids category (Apple) or the Families program (Google Play).

## App Review notes (App Store Connect)

Paste into App Review Information → Notes:

> Trueline counts bodyweight exercises with the camera and lets users earn screen time by doing them.
>
> It includes an optional "Backflips (advanced)" exercise for experienced athletes. It is off by
> default and never shown in onboarding. To turn it on: Settings → Backflips → Backflips (advanced).
> A safety screen asks the user to confirm they are 18 or older, can already land a standing
> backflip, will use a soft surface with a spotter, will stop when tired, and accept the risk. It
> stays off for anyone who reported a heart, back or neck condition, a pregnancy or an injury.
>
> A clean backflip earns the same screen time as 10 push-ups, and only 5 flips a day earn anything.
> There is no bonus beyond that, only a badge that is just for show. The app never prompts, reminds or
> challenges anyone to do a backflip.
>
> To test without flipping: after turning backflips on, turn on Settings → Backflips → Screen test,
> start a backflip set and point the phone's back camera at a video of a backflip, filmed side-on and
> showing the whole body. Screen test sets are counted but never earn screen time.

## Google Play Console

- **App content → Target audience**: don't include children's age groups.
- **App access**: add the same steps as above, so the reviewer can reach the feature.
- Use the same notes as above in the release notes for the review team, if asked.

## If a reviewer objects

Lower `FLIP_PUSHUPS` in `src/screentime/rules.ts` (2.5 makes a flip worth a pull-up, as before) and
resubmit. Nothing else needs to change.

## Still to do (not code)

- Have a lawyer add an assumption-of-risk clause for backflips to the terms of use, and link it from
  the safety screen once it exists.
- Re-read Guideline 1.4 and the Play Violence policy before each submission. Both change.

Sources: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/),
[Google Play: Violence](https://support.google.com/googleplay/android-developer/answer/9878810).
