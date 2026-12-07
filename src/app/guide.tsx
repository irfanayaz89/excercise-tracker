import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { EXERCISES, isExercise, isTimed, viewFor } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { TECHNIQUE } from '@/features/exercise/technique';
import { TechniqueSteps } from '@/features/exercise/TechniqueList';
import { PLACEMENT, rotationCopy } from '@/session/copy';
import { confirmRotationOff, rotationRecentlyConfirmed } from '@/session/rotationCheck';
import { targetFor, useSettings, type Settings } from '@/storage/settings';
import { HoldDiagram, RepDiagram } from '@/ui/Diagrams';
import { ExerciseAnimation } from '@/ui/ExerciseAnimation';
import { OrientationPicker } from '@/ui/OrientationPicker';
import { Glow } from '@/features/today/Surfaces';
import { Body, Button, Display, Label, Strong } from '@/ui/primitives';
import { Stagger } from '@/ui/Stagger';
import { BackPill, ProgressBar, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { color, space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';

/**
 * The short guide shown before a set, two pages: where the phone goes (with
 * the animation), then how to do the exercise, the top mistakes and what counts.
 * The full technique (breathing, how much to start with, safety) stays on each
 * exercise's own screen.
 *
 * `?ex=<exercise>&view=1` opens it to read only (from an exercise's screen):
 * the last page closes instead of starting a set.
 */
export default function Guide() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const guard = useTapGuard();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ ex?: string; view?: string }>();
  const [s, update] = useSettings();
  const exercise: Exercise = isExercise(params.ex) ? params.ex : s.exercise;
  const viewOnly = params.view === '1';
  const art = Math.min(width, 560) - space.xl * 4;
  const pages = guidePages(exercise, s, art, update);
  const [page, setPage] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const last = page === pages.length - 1;
  const p = pages[page];

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [page]);

  const start = guard(() => router.replace('/session'));
  const next = () => {
    // Moving on from the set-up page, which says to turn on auto-rotate in landscape, counts as a
    // yes: starting the set straight after doesn't ask again.
    if (page === 0 && s.orientation === 'landscape') confirmRotationOff();
    if (last) {
      if (viewOnly) router.back();
      else start();
    } else setPage(page + 1);
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      <Glow />
      <View style={[styles.top, { paddingTop: topPad }]}>
        <View style={styles.header}>
          <Label tone="vial">{`${viewOnly ? 'How to' : 'Before your set'} · ${EXERCISES[exercise].label}`}</Label>
          <BackPill label="Close" onPress={() => router.back()} />
        </View>
        <View accessible accessibilityLabel={`Step ${page + 1} of ${pages.length}`}>
          <ProgressBar value={(page + 1) / pages.length} />
        </View>
        <Label>{`Step ${page + 1} of ${pages.length}`}</Label>
      </View>

      <View style={{ flex: 1 }}>
        <ScrollView ref={scroll} contentContainerStyle={[styles.page, { paddingBottom: space.xl }]}>
          <Stagger key={page} gap={space.xl}>
            <Display size={type.headline}>{p.title}</Display>
            <View style={{ gap: space.lg }}>{p.body}</View>
          </Stagger>
        </ScrollView>
      </View>

      <View style={[styles.footer, { paddingBottom: bottomPad }]}>
        <View style={styles.nav}>
          {page > 0 && <Button label="Back" variant="ghost" size="lg" style={{ flex: 1 }} onPress={() => setPage(page - 1)} />}
          <Button label={last ? (viewOnly ? 'Got it' : 'Start set') : 'Next'} size="lg" style={{ flex: page > 0 ? 2 : 1 }} onPress={next} />
        </View>
        {!viewOnly && (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            style={{ alignSelf: 'center' }}
            onPress={guard(() => {
              update({ experience: 'quick' });
              router.replace('/session');
            })}
          >
            <Label tone="muted">I know this · switch to Quick mode (shorter guides and cues)</Label>
          </Pressable>
        )}
      </View>
    </View>
  );
}

interface Page {
  title: string;
  body: React.ReactNode;
}

/** The guide's two pages for one exercise: where the phone goes, then how to do it and what counts. */
function guidePages(exercise: Exercise, s: Settings, art: number, update: (p: Partial<Settings>) => void): Page[] {
  const timed = isTimed(exercise);
  const camView = viewFor(exercise, s.views);
  // Pull-ups and backflips always run in portrait.
  const pull = exercise === 'pullup' || !!EXERCISES[exercise].portraitOnly;
  const t = TECHNIQUE[exercise];

  const setup: Page = {
    title: 'Set up',
    body: (
      <>
        {!pull && <OrientationPicker value={s.orientation} onChange={(orientation) => update({ orientation })} />}
        <ExerciseAnimation exercise={exercise} orientation={pull ? 'portrait' : s.orientation} width={art} view={camView} />
        <Body tone="muted">{placementText(exercise, s)}</Body>
        {!pull && s.orientation === 'landscape' && !rotationRecentlyConfirmed() && <RotationNote />}
      </>
    ),
  };

  const how: Page = {
    title: 'How to do it',
    body: (
      <>
        {timed ? <HoldDiagram width={art} exercise={exercise} /> : <RepDiagram width={art} exercise={exercise} />}
        <TechniqueSteps exercise={exercise} compact />
        <View style={{ gap: space.xs }} accessibilityRole="list">
          {t.avoid.slice(0, 3).map((a) => (
            <View key={a} style={styles.row}>
              <Strong tone="cue" style={{ width: 18 }}>
                ✕
              </Strong>
              <Body style={{ flex: 1 }} size={type.note}>
                {a}
              </Body>
            </View>
          ))}
        </View>
        <View style={styles.note}>
          <Strong>{timed ? 'How the clock works' : 'What counts'}</Strong>
          <Body tone="muted" size={type.detail}>
            {countsText(exercise, s)}
          </Body>
        </View>
      </>
    ),
  };

  return [setup, how];
}

/** Where the phone goes and what must be in view, in two short sentences. */
function placementText(exercise: Exercise, s: Settings): string {
  const place = PLACEMENT[s.orientation];
  const easy = s.difficulty === 'easy';
  if (exercise === 'backflip') {
    return 'Portrait, on a tripod or propped up at hip height, 3–5 m away, side-on to you. Keep your whole body in view with room above your head for the jump.';
  }
  if (exercise === 'squat') {
    return `Portrait, upright on the floor or a low shelf, 2–3 m away, side-on to you. ${
      easy ? 'Hips, knees and feet in view is enough.' : 'Keep head to feet in view.'
    }`;
  }
  if (exercise === 'pullup') {
    return 'Portrait, 2–2.5 m from the bar, about waist high (or on the floor, leaning back). Keep the bar, your hands, face and hips in view.';
  }
  if (viewFor(exercise, s.views) === 'front') {
    return 'Upright on the floor 1.2–2 m beyond your hands, facing you. Keep your face, shoulders and both hands in view.';
  }
  const where = exercise === 'sidePlank' ? 'facing you' : 'side-on to you';
  return `${place.how} About ${place.distance} away, ${where}, level with your hips. ${
    easy ? 'Shoulders and hips in view is enough.' : 'Keep head to feet in view.'
  }`;
}

/** Landscape: Rotation Lock must be off, or the picture can reach the tracker upside down. */
function RotationNote() {
  const c = rotationCopy(Platform.OS);
  return (
    <View style={styles.warn}>
      <Strong tone="cue">{`First, ${c.title.charAt(0).toLowerCase()}${c.title.slice(1)}`}</Strong>
      <Body size={type.detail}>{c.body}</Body>
    </View>
  );
}

/** What counts (or how the clock runs), in a couple of short sentences. */
function countsText(exercise: Exercise, s: Settings): string {
  const easy = s.difficulty === 'easy';
  const test = s.plankTestMode && isTimed(exercise) ? ' Test mode: the hold ends at the first real form break.' : '';
  const rest = ' Rest any time; your count is kept.';
  switch (exercise) {
    case 'pushup':
      return (
        (easy
          ? 'Get into position and counting starts. Easy mode just counts.'
          : 'Hold a plank to start. Down to about 90°, then all the way up. Half reps don’t count; form slips are flagged.') + rest
      );
    case 'squat':
      return (
        (easy
          ? 'Stand still, side-on, to start. Bend your knees and stand back up. Easy mode just counts.'
          : 'Stand still, side-on, to start. Down until your thighs are about level, then all the way up. Half squats don’t count; folding forward or bouncing is flagged.') +
        rest
      );
    case 'pullup':
      return (
        (easy
          ? 'Hang still to start. Chin over the bar counts. Easy mode just counts.'
          : 'Hang still to start. Chin over the bar, then back to straight arms. Kips and half reps don’t count; swinging or dropping is flagged.') +
        rest
      );
    case 'crunch':
      return (
        (easy
          ? 'Lie still to start. Curl up a little, then lower. Easy mode just counts.'
          : 'Lie still to start. Curl until your shoulder blades leave the floor, then lower. Half crunches don’t count.') + rest
      );
    case 'backflip':
      return (
        (easy
          ? 'Stand still side-on to start. Flip back and land on your feet. Easy mode just counts landings.'
          : 'Stand still side-on to start. Flip back, land on your feet and stand. Hands or knees down, front flips and handsprings don’t count; deep or stepped landings are flagged.') +
        rest
      );
    case 'plank':
      return 'Get into your plank and the clock starts. It runs while your body stays in one straight line.' + test;
    case 'sidePlank':
      return (
        `Lift your hips facing the phone and the clock starts. Each side is timed on its own${
          targetFor(s, 'sidePlank') > 0 ? `; at ${targetFor(s, 'sidePlank')} s you’ll hear “switch sides”` : ''
        }.` + test
      );
  }
}

const styles = StyleSheet.create({
  // Opaque and on top, so content scrolled under the header never shows through it.
  top: {
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingBottom: space.sm,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    zIndex: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  page: { paddingHorizontal: space.xl, paddingTop: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  note: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: 22,
    backgroundColor: color.glass,
    borderWidth: 1,
    borderColor: color.glassLine,
  },
  footer: {
    gap: space.md,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    backgroundColor: color.ground,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  nav: { flexDirection: 'row', gap: space.md },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  warn: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: 22,
    backgroundColor: color.cueSoft,
    borderWidth: 1,
    borderColor: color.cue,
  },
});
