import { Canvas, createPicture, Picture, Skia, TileMode, useFont, type SkFont, type SkPicture } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { runOnJS, runOnUI, useDerivedValue, useReducedMotion } from 'react-native-reanimated';
import { DotTime, flush, rgba, useTime } from '@/features/living/dots';
import { newSceneState, sceneFrame, SMALL_COUNT, type SceneState, type Setup } from './scene';

/**
 * The set-up animation (see scene.ts) on a Skia canvas: each frame is worked out and drawn on the UI
 * thread, so React only hears about it when the card moves on to another step (for its words).
 */

const GEIST_LIGHT = require('@expo-google-fonts/geist/300Light/Geist_300Light.ttf');
const GEIST = require('@expo-google-fonts/geist/400Regular/Geist_400Regular.ttf');

/**
 * What a picture keeps between frames: the scene's own state, the step it last told React about,
 * and the room drawn as a picture of its own (it only changes while the camera moves).
 */
type Held = { st: SceneState; told: number; room?: SkPicture };
declare global {
  var __howTo: Record<number, Held> | undefined;
}
let nextId = 1;

export interface HowToSceneProps {
  setup: Setup;
  width: number;
  height: number;
  /** Full screen, one chosen step at a time; otherwise the card, which loops by itself. */
  guide?: boolean;
  /** The step to show: the guide's, or the card's when it doesn't loop. */
  step: number;
  /** The card loops through its steps (off for reduced motion and screen readers). */
  loop?: boolean;
  /** A tap on one of the card's step bars: its step, and a count that changes with every tap. */
  jumpStep?: number;
  jumpN?: number;
  /** Full screen, the band between the top bar and the words below, px from the top. */
  top?: number;
  clear?: number;
  /** The card moved on to another step by itself. */
  onStep?: (step: number) => void;
  /** Off when the screen is covered or the app is in the background: the picture stops. */
  active: boolean;
}

export function HowToScene(props: HowToSceneProps) {
  return (
    <DotTime active={props.active && props.width > 0 && props.height > 0} fps={120}>
      <Scene {...props} />
    </DotTime>
  );
}

function Scene({
  setup,
  width,
  height,
  guide = false,
  step,
  loop = true,
  jumpStep = 0,
  jumpN = 0,
  top,
  clear,
  onStep,
  active,
}: HowToSceneProps) {
  const t = useTime();
  const reduce = useReducedMotion();
  const [id] = useState(() => nextId++);
  const small = useFont(GEIST, 13);
  const mid = useFont(GEIST, 15);
  const big = useFont(GEIST_LIGHT, guide ? 60 : 48);
  const bigSmall = useFont(GEIST_LIGHT, SMALL_COUNT);

  // The scene's state lives on the UI thread with the picture, and goes when it does.
  useEffect(() => {
    return () => {
      runOnUI((k: number) => {
        'worklet';
        if (globalThis.__howTo) delete globalThis.__howTo[k];
      })(id);
    };
  }, [id]);

  const tell = onStep ?? noop;
  const picture = useDerivedValue(() => {
    const all = (globalThis.__howTo ??= {});
    let held = all[id];
    if (!held) held = all[id] = { st: newSceneState(), told: -1 };
    const W = width;
    const H = height;
    const f = sceneFrame(held.st, {
      setup,
      W,
      H,
      guide,
      reduce,
      t: t.value,
      step,
      loop: loop && !reduce,
      jumpStep,
      jumpN,
      top: top && top > 0 ? top : undefined,
      clear: clear && clear > 0 ? clear : undefined,
      // Without a kept picture (first frame, or state from older code) the room is drawn again.
      roomCache: !!held.room,
    });
    if (f.room) held.room = createPicture((canvas) => flush(canvas, f.room as NonNullable<typeof f.room>, 0, true));
    else if (f.room === undefined) held.room = createPicture(() => {});
    if (f.step !== held.told) {
      held.told = f.step;
      runOnJS(tell)(f.step);
    }
    return createPicture((canvas) => {
      canvas.drawColor(rgba('3,5,10', 1));
      if (f.glow && W > 0 && H > 0) {
        const paint = Skia.Paint();
        paint.setShader(
          Skia.Shader.MakeRadialGradient(
            { x: f.glow[0], y: f.glow[1] },
            Math.max(1, f.glow[2]),
            [rgba('79,216,194', 0.16), rgba('52,118,168', 0.07), rgba('3,5,10', 0)],
            [0, 0.5, 1],
            TileMode.Clamp,
          ),
        );
        canvas.drawRect({ x: 0, y: 0, width: W, height: H }, paint);
      }
      // The room: drawn just now, or kept from an earlier frame.
      if (f.room !== undefined && held.room) canvas.drawPicture(held.room);
      flush(canvas, f.batch, 0, true);
      for (const l of f.labels) {
        const font: SkFont | null = l.size === 3 ? bigSmall : l.size === 2 ? big : l.size === 1 ? mid : small;
        if (!font) continue;
        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        paint.setColor(rgba(l.rgb, Math.round(l.a * 20) / 20));
        const w = font.measureText(l.text).width;
        // Centred on its point, but never off the edge of the picture.
        let x = l.align === 1 ? l.x - w / 2 : l.x;
        x = Math.max(6, Math.min(W - w - 6, x));
        canvas.drawText(l.text, x, l.y, paint, font);
      }
    });
  });

  return (
    <View style={{ width, height }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Canvas style={StyleSheet.absoluteFill}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}

function noop() {}
