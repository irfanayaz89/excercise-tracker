import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useState } from 'react';
import { Keyboard, PanResponder, PixelRatio, StyleSheet, View } from 'react-native';
import { runOnJS, runOnUI, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { AppTiles } from './AppTiles';
import { createLightRenderer, createOrbRenderer } from './render';
import { APP_KINDS, createScene, STAGE_H, TILE_FIELDS, type Hero, type Scene } from './scene';
import { orb } from './theme';

/** Points per light-field pixel, sharpest first. The field is soft, so even the coarsest reads well. */
const LIGHT_STEPS = [2, 3, 5, 8];
/** Where every phone starts: sharp enough to look right, light enough for any phone's GPU. */
const LIGHT_START = 1;

/** Where the picture sits on screen: its top-left corner and width, in points, and its scale. */
export interface Stage {
  left: number;
  top: number;
  width: number;
  k: number;
}

/**
 * Everything the picture needs on the UI thread. The scene, its GPU drawing and the frame loop all
 * live there, so the dots keep their 60 fps however busy the JavaScript thread gets (a new step
 * rendering, typing, a slow phone).
 */
interface UiOrb {
  scene: Scene;
  orb: { gl: ExpoWebGLRenderingContext; draw: ReturnType<typeof createOrbRenderer>['draw'] } | null;
  light: ReturnType<typeof createLightRenderer> | null;
  /** Frames since the start, and when the GPU was last handed each picture. */
  n: number;
  /** Frames skipped between drawings of the dots (0 on a phone), and the GPU waits behind that choice. */
  skip: number;
  waitSum: number;
  waits: number;
  /** Good stretches needed before trying a faster rate again; grows each time a try fails. */
  calm: number;
  patience: number;
  /** The light field: drawings since its view started, the quickest timed one (ms), whether a
   * coarser view was asked for, and how many frames apart it is drawn. */
  lightDraws: number;
  lightBest: number;
  lightAsked: boolean;
  lightEvery: number;
}
declare global {
  var __trueOrbs: Record<number, UiOrb> | undefined;
  var __EXGLContexts: Record<string, ExpoWebGLRenderingContext> | undefined;
}

let nextId = 1;

/** The intro's one picture. Its scene lives on the UI thread; this handle sends it what to show. */
export interface OrbHandle {
  id: number;
  aim(hero: Hero, hours: number | null): void;
  setReduce(v: boolean): void;
  dragStart(): void;
  dragMove(dx: number, dtSec: number): void;
  dragEnd(): void;
}

function makeHandle(): OrbHandle {
  const id = nextId++;
  runOnUI((i: number) => {
    'worklet';
    globalThis.__trueOrbs = globalThis.__trueOrbs ?? {};
    globalThis.__trueOrbs[i] = {
      scene: createScene(),
      orb: null,
      light: null,
      n: 0,
      skip: 0,
      waitSum: 0,
      waits: 0,
      calm: 0,
      patience: 2,
      lightDraws: 0,
      lightBest: 1e9,
      lightAsked: false,
      lightEvery: 2,
    };
  })(id);
  const on = (fn: (s: Scene, a: unknown, b: unknown) => void) => (a?: unknown, b?: unknown) =>
    runOnUI((i: number, x: unknown, y: unknown) => {
      'worklet';
      const u = globalThis.__trueOrbs?.[i];
      if (u) fn(u.scene, x, y);
    })(id, a, b);
  return {
    id,
    aim: on((s, h, hrs) => {
      'worklet';
      s.aim(h as Hero, hrs as number | null);
    }),
    setReduce: on((s, v) => {
      'worklet';
      s.setReduce(v as boolean);
    }),
    dragStart: on((s) => {
      'worklet';
      s.dragStart();
    }),
    dragMove: on((s, dx, dt) => {
      'worklet';
      s.dragMove(dx as number, dt as number);
    }),
    dragEnd: on((s) => {
      'worklet';
      s.dragEnd();
    }),
  };
}

/** One scene for the whole intro: the dots keep their state from step to step. */
export function useOrbScene() {
  const handle = useState(makeHandle)[0];
  useEffect(
    () => () =>
      runOnUI((i: number) => {
        'worklet';
        if (globalThis.__trueOrbs) delete globalThis.__trueOrbs[i];
      })(handle.id),
    [handle],
  );
  return handle;
}

/** Drag across the picture to spin it; let go and it coasts back to its slow drift. */
export const useSpin = (scene: OrbHandle) => useState(() => spinHandlers(scene))[0];

function spinHandlers(scene: OrbHandle) {
  let lastDx = 0;
  let lastT = 0;
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3,
    onPanResponderTerminationRequest: () => true,
    onPanResponderGrant: () => {
      Keyboard.dismiss();
      lastDx = 0;
      lastT = Date.now();
      scene.dragStart();
    },
    onPanResponderMove: (_, g) => {
      const now = Date.now();
      scene.dragMove(g.dx - lastDx, (now - lastT) / 1000);
      lastDx = g.dx;
      lastT = now;
    },
    onPanResponderRelease: () => scene.dragEnd(),
    onPanResponderTerminate: () => scene.dragEnd(),
  }).panHandlers;
}

function attach(id: number, kind: 'orb' | 'light', ctxId: number) {
  'worklet';
  const u = globalThis.__trueOrbs?.[id];
  const gl = globalThis.__EXGLContexts?.[String(ctxId)];
  if (!u || !gl) return;
  try {
    if (kind === 'orb') u.orb = { gl, draw: createOrbRenderer(gl, u.scene.r.hook, u.scene.r.held.shape).draw };
    else {
      u.light = createLightRenderer(gl);
      u.lightDraws = 0;
      u.lightBest = 1e9;
      u.lightAsked = false;
      u.lightEvery = 2;
    }
  } catch (e) {
    console.warn(`The intro's ${kind} could not start:`, String(e));
  }
}

const now = () => {
  'worklet';
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
};

/**
 * Everything behind the intro's words: the Living light field across the screen, then the apps
 * behind the shape, the dots, and the apps in front. Decorative, so hidden from screen readers.
 */
export function OrbBackdrop({
  scene,
  hero,
  hours,
  stage,
  screen,
}: {
  scene: OrbHandle;
  hero: Hero;
  hours: number | null;
  stage: Stage;
  screen: { width: number; height: number };
}) {
  const reduce = useReducedMotion();
  const tiles = useSharedValue<number[]>(new Array(APP_KINDS.length * TILE_FIELDS).fill(0));
  // What the UI-thread loop reads each frame.
  const layout = useSharedValue({ width: stage.width, k: stage.k });
  const reduceSv = useSharedValue(reduce);
  const lightStepSv = useSharedValue(LIGHT_START);
  const [lightStep, setLightStep] = useState(LIGHT_START);
  useEffect(() => {
    layout.value = { width: stage.width, k: stage.k };
  }, [layout, stage.width, stage.k]);
  useEffect(() => {
    reduceSv.value = reduce;
    scene.setReduce(reduce);
  }, [scene, reduce, reduceSv]);
  useEffect(() => {
    lightStepSv.value = lightStep;
  }, [lightStep, lightStepSv]);
  const stageH = STAGE_H * stage.k;

  // The picture answers as soon as the answer lands.
  const heroKey = JSON.stringify(hero);
  useEffect(() => {
    scene.aim(hero, hours);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, heroKey, hours]);

  const id = scene.id;
  useFrameCallback((info) => {
    'worklet';
    const u = globalThis.__trueOrbs?.[id];
    if (!u) return;
    const dt = info.timeSincePreviousFrame == null ? 1 / 60 : info.timeSincePreviousFrame / 1000;
    const L = layout.value;
    const s = u.scene;
    s.setLayout(L.width, L.k);
    s.tick(dt);
    u.n++;

    // GL calls only queue up for the GPU. Before handing it a new frame, wait for the last one, so a
    // slow GPU never falls behind (the picture would lag seconds behind the words). On a phone the
    // last frame is long done by then and the wait is a fraction of a millisecond. Where the GPU keeps
    // us waiting, draw every other (or third, fourth) frame instead, so the UI thread stays free for
    // scrolling and taps; when the waits go away, try every frame again, more cautiously each time.
    const o = u.orb;
    if (o) {
      try {
        if (u.n % (u.skip + 1) === 0) {
          const w0 = now();
          o.gl.getError();
          u.waitSum += now() - w0;
          u.waits++;
          if (u.waits === 30) {
            const avg = u.waitSum / u.waits;
            u.waitSum = 0;
            u.waits = 0;
            if (avg > 5 && u.skip < 3) {
              u.skip++;
              u.calm = 0;
            } else if (avg < 2 && u.skip > 0 && ++u.calm >= u.patience) {
              u.skip--;
              u.calm = 0;
              u.patience = Math.min(u.patience * 2, 32);
            }
          }
          o.draw(s, L.width, STAGE_H * L.k, o.gl.drawingBufferWidth / L.width, reduceSv.value);
        }
      } catch (e) {
        console.warn('The intro stopped drawing its dots:', String(e));
        u.orb = null;
      }
    }

    // The light field moves slowly, so every other frame is plenty. A few of its drawings are timed
    // (not the first two: those include the GPU setting it up). If it is too slow it steps to coarser
    // pixels; at the coarsest it is drawn less often instead, so it always keeps moving.
    const l = u.light;
    if (l && u.n % u.lightEvery === 0) {
      try {
        l.gl.getError();
        const t0 = now();
        l.draw(s);
        u.lightDraws++;
        if (!u.lightAsked && u.lightDraws >= 3 && u.lightDraws <= 6) {
          l.gl.getError();
          u.lightBest = Math.min(u.lightBest, now() - t0);
          if (u.lightDraws === 6 && u.lightBest > 6) {
            const step = lightStepSv.value;
            const last = LIGHT_STEPS.length - 1;
            if (step < last) {
              const want = LIGHT_STEPS[step] * Math.sqrt(u.lightBest / 6);
              const next = LIGHT_STEPS.findIndex((v) => v >= want);
              runOnJS(setLightStep)(next === -1 ? last : Math.max(next, step + 1));
              u.lightAsked = true;
            } else u.lightEvery = Math.min(12, Math.max(2, Math.ceil((u.lightBest * 1.25) / (1000 / 60))));
          }
        }
      } catch (e) {
        console.warn('The intro stopped drawing its light:', String(e));
        u.light = null;
      }
    }
    tiles.value = s.r.tiles.slice();
  });

  const ps = PixelRatio.get() * LIGHT_STEPS[lightStep];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: orb.bg }]} />
      <GLView
        key={`${Math.round(screen.width)}x${Math.round(screen.height)}@${lightStep}`}
        enableExperimentalWorkletSupport
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: screen.width / ps,
          height: screen.height / ps,
          transformOrigin: 'top left',
          transform: [{ scale: ps }],
        }}
        onContextCreate={(gl) => runOnUI(attach)(id, 'light', gl.contextId)}
      />
      <View style={{ position: 'absolute', left: stage.left, top: stage.top, width: stage.width, height: stageH }}>
        <AppTiles data={tiles} behind height={stageH} />
        <GLView
          key={`${Math.round(stage.width)}x${Math.round(stageH)}`}
          enableExperimentalWorkletSupport
          style={StyleSheet.absoluteFill}
          msaaSamples={0}
          onContextCreate={(gl) => runOnUI(attach)(id, 'orb', gl.contextId)}
        />
        <AppTiles data={tiles} behind={false} height={stageH} />
      </View>
    </View>
  );
}
