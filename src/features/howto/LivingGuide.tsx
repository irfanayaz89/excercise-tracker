import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { EXERCISES, isExercise, viewFor } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { countsText } from '@/features/exercise/guideText';
import { TechniqueSteps } from '@/features/exercise/TechniqueList';
import { geist, orb } from '@/features/onboarding/orb/theme';
import { PLACEMENT, rotationCopy } from '@/session/copy';
import { confirmRotationOff, rotationRecentlyConfirmed } from '@/session/rotationCheck';
import { useSettings } from '@/storage/settings';
import { Body, Button, Strong } from '@/ui/primitives';
import { useBottomPad, useTopPad } from '@/ui/StepChrome';
import { space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { HowToScene } from './HowToScene';
import { IconButton, OnlyWay, Segmented, Sheet, StepBars, useAppActive } from './parts';
import { canTurn, captionsFor, setupFor, STEP_COUNT } from './scene';

/**
 * The set-up guide in Living light: the card's animation full screen, one step at a time, moved on
 * by the person rather than a timer. It comes before a set in guided mode and before anyone's first
 * set of an exercise, and opens to look at only from the card (`?view=1`): then the last step closes
 * instead of starting the set.
 */
export function LivingGuide() {
  const params = useLocalSearchParams<{ ex?: string; view?: string }>();
  // The picture is framed into the space between the top bar and the words, which change height by step.
  const [band, setBand] = useState({ top: 0, clear: 0 });
  const onBand = useCallback((k: 'top' | 'clear', v: number) => setBand((b) => (Math.abs(b[k] - v) < 1 ? b : { ...b, [k]: v })), []);
  const [s, update] = useSettings();
  const exercise: Exercise = isExercise(params.ex) ? params.ex : s.exercise;
  const viewOnly = params.view === '1';
  const guard = useTapGuard();
  const { width, height } = useWindowDimensions();
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(false);
  const info = EXERCISES[exercise];
  const view = viewFor(exercise, s.views);
  const easy = s.difficulty === 'easy';
  const setup = useMemo(() => setupFor(exercise, s.orientation, view, easy), [exercise, s.orientation, view, easy]);
  const captions = useMemo(
    () => captionsFor(setup, { easy, backCamera: !!info.backCamera || s.camera === 'back', aloud: s.voice && s.countAloud }),
    [setup, easy, info.backCamera, s.camera, s.voice, s.countAloud],
  );
  const last = step === STEP_COUNT - 1;
  const [title, sub] = captions[step];
  const turn = canTurn(exercise);
  // Asked once a while: landscape only tracks well with the picture turning with the phone.
  const [askRotation] = useState(() => !rotationRecentlyConfirmed());
  const rotationNote = step === 0 && turn && s.orientation === 'landscape' && askRotation;

  const go = useCallback(
    (to: number) => {
      // Moving on from the phone's step in landscape, which says to turn on auto-rotate, counts as
      // a yes: starting the set straight after doesn't ask again.
      if (step === 0 && to > 0 && turn && s.orientation === 'landscape') confirmRotationOff();
      setStep(Math.max(0, Math.min(STEP_COUNT - 1, to)));
    },
    [step, turn, s.orientation],
  );
  const startSet = guard(() => router.replace('/session'));
  const next = () => {
    if (!last) go(step + 1);
    else if (viewOnly) router.back();
    else startSet();
  };

  // Android's back button steps back through the guide before it leaves it.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (form || step === 0) return false;
        setStep((n) => Math.max(0, n - 1));
        return true;
      });
      return () => sub.remove();
    }, [form, step]),
  );

  // Screen readers hear each new step as it comes.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    AccessibilityInfo.announceForAccessibility(`Step ${step + 1} of ${STEP_COUNT}. ${title}. ${sub}`);
  }, [step, title, sub]);

  return (
    <View style={{ flex: 1, backgroundColor: orb.bg }}>
      <View style={StyleSheet.absoluteFill}>
        <HowToScene
          setup={setup}
          width={width}
          height={height}
          guide
          step={step}
          loop={false}
          top={band.top}
          clear={band.clear}
          active={focused && appActive && !form}
        />
      </View>

      <View style={[styles.top, { paddingTop: topPad }]} onLayout={(e) => onBand('top', e.nativeEvent.layout.y + e.nativeEvent.layout.height + 4)}>
        <View style={styles.topRow}>
          <IconButton icon="close" label={viewOnly ? 'Close the guide' : 'Close, without starting'} onPress={() => router.back()} />
          <View style={{ flex: 1 }}>
            <StepBars count={STEP_COUNT} step={step} titles={captions.map((c) => c[0])} onPick={go} />
          </View>
          {last ? (
            <View style={{ width: 44 }} />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel="Skip to the last step" hitSlop={8} onPress={() => go(STEP_COUNT - 1)} style={styles.skip}>
              <Text style={styles.skipText} maxFontSizeMultiplier={1.3}>
                Skip
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.bottom} pointerEvents="box-none" onLayout={(e) => onBand('clear', e.nativeEvent.layout.y + BOTTOM_FADE - 8)}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={orb.bg} stopOpacity={0} />
              <Stop offset="0.35" stopColor={orb.bg} stopOpacity={0.85} />
              <Stop offset="1" stopColor={orb.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
        </Svg>
        <View style={[styles.panel, { paddingBottom: bottomPad }]}>
          <Animated.View key={`${step}|${title}`} entering={FadeIn.duration(240)} style={{ gap: space.xs }} accessible>
            <Text style={styles.stepNo} maxFontSizeMultiplier={1.4}>{`Step ${step + 1} of ${STEP_COUNT} · ${info.label}`}</Text>
            <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
              {title}
            </Text>
            <Text style={styles.sub} maxFontSizeMultiplier={1.4}>
              {sub}
            </Text>
          </Animated.View>

          {step === 0 &&
            (turn ? (
              <Segmented
                label="Phone orientation"
                value={s.orientation}
                onChange={(orientation) => update({ orientation })}
                options={(['landscape', 'portrait'] as const).map((o) => ({
                  value: o,
                  label: PLACEMENT[o].label,
                  a11y: `${PLACEMENT[o].label}, about ${PLACEMENT[o].spoken} away`,
                  phone: o,
                }))}
              />
            ) : (
              <OnlyWay text="Portrait only: the phone stands upright" />
            ))}
          {rotationNote && <RotationNote />}

          {last && (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setForm(true)} style={styles.link}>
              <Text style={styles.linkText} maxFontSizeMultiplier={1.3}>
                {info.kind === 'hold' ? 'How to hold it right, and how the clock works' : 'How to do it right, and what counts'}
              </Text>
            </Pressable>
          )}

          <View style={styles.nav}>
            {step > 0 && <Button label="Back" variant="ghost" size="lg" style={{ flex: 1 }} onPress={() => go(step - 1)} />}
            <Button label={last ? (viewOnly ? 'Done' : 'Start set') : 'Next'} size="lg" style={{ flex: step > 0 ? 2 : 1 }} onPress={next} />
          </View>
          {last && !viewOnly && s.experience !== 'quick' && (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              style={styles.quiet}
              onPress={guard(() => {
                update({ experience: 'quick' });
                router.replace('/session');
              })}
            >
              <Text style={styles.quietText} maxFontSizeMultiplier={1.3}>
                Start, and skip this guide from now on
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      <Sheet open={form} title="How to do it right" onClose={() => setForm(false)}>
        <TechniqueSteps exercise={exercise} />
        <View style={styles.counts}>
          <Strong>{info.kind === 'hold' ? 'How the clock works' : 'What counts'}</Strong>
          <Body tone="muted" size={type.detail}>
            {countsText(exercise, s)}
          </Body>
        </View>
      </Sheet>
    </View>
  );
}

/** Landscape: Rotation Lock must be off, or the picture can reach the tracker upside down. */
function RotationNote() {
  const c = rotationCopy(Platform.OS);
  return (
    <View style={styles.warn} accessible>
      <Text style={styles.warnTitle} maxFontSizeMultiplier={1.3}>{`First, ${c.title.charAt(0).toLowerCase()}${c.title.slice(1)}`}</Text>
      <Text style={styles.warnBody} maxFontSizeMultiplier={1.3} numberOfLines={4}>
        {c.body}
      </Text>
    </View>
  );
}

/** The see-through fade above the guide's words. */
const BOTTOM_FADE = 72;

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.lg, width: '100%', maxWidth: 600, alignSelf: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skip: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  skipText: { fontFamily: geist.regular, fontSize: type.detail, color: orb.ink2 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: BOTTOM_FADE },
  panel: { paddingHorizontal: space.xl, gap: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  stepNo: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted },
  title: { fontFamily: geist.light, fontSize: type.displayM, color: orb.ink, letterSpacing: -0.4 },
  sub: { fontFamily: geist.regular, fontSize: type.detail, color: orb.ink2, lineHeight: 22 },
  link: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  linkText: { fontFamily: geist.regular, fontSize: type.note, color: orb.acc, textDecorationLine: 'underline' },
  nav: { flexDirection: 'row', gap: space.md },
  quiet: { alignSelf: 'center', minHeight: 36, justifyContent: 'center' },
  quietText: { fontFamily: geist.regular, fontSize: type.caption, color: orb.muted },
  warn: { gap: 4, padding: space.md, borderRadius: 18, backgroundColor: orb.warnA(0.1), borderWidth: 1, borderColor: orb.warnA(0.5) },
  warnTitle: { fontFamily: geist.medium, fontSize: type.note, color: orb.warn },
  warnBody: { fontFamily: geist.regular, fontSize: type.caption, color: orb.ink2, lineHeight: 18 },
  counts: { gap: space.xs, padding: space.lg, borderRadius: 22, backgroundColor: 'rgba(10,16,24,0.6)', borderWidth: 1, borderColor: orb.line2 },
});
