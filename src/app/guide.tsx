import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { EXERCISES, isExercise, isTimed, viewFor } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { TECHNIQUE } from '@/features/exercise/technique';
import { TechniqueSteps } from '@/features/exercise/TechniqueList';
import { rotationCopy } from '@/session/copy';
import { countsText, placementText } from '@/features/exercise/guideText';
import { confirmRotationOff, rotationRecentlyConfirmed } from '@/session/rotationCheck';
import { useSettings, type Settings } from '@/storage/settings';
import { HoldDiagram, RepDiagram } from '@/ui/Diagrams';
import { ExerciseAnimation } from '@/ui/ExerciseAnimation';
import { OrientationPicker } from '@/ui/OrientationPicker';
import { Glow } from '@/features/today/Surfaces';
import { Body, Button, Display, Label, Strong } from '@/ui/primitives';
import { Stagger } from '@/ui/Stagger';
import { BackPill, ProgressBar, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { color, space, themeName, type } from '@/ui/theme';
import { LivingGuide } from '@/features/howto/LivingGuide';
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
  return themeName === 'living' ? <LivingGuide /> : <ClassicGuide />;
}

function ClassicGuide() {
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
