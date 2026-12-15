import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { runOnUI, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { beatOf } from '@/features/living/dots';
import { LIGHT_PALETTE } from '@/features/onboarding/orb/scene';
import { orb } from '@/features/onboarding/orb/theme';

/**
 * Points per light-field pixel. The field is soft, so a coarse grid scaled up reads the same and
 * the GPU shades a ninth of the pixels.
 */
const PIXEL = 3;
/** The light drifts slowly, so 30 drawings a second look the same as 60 and cost half. */
const PER_SECOND = 30;

/**
 * The intro's light field as a Skia shader. It runs on the GPU from the UI thread with no waiting,
 * where the old GL view made the UI thread wait for every drawing (and, on the Simulator, shaded
 * on the CPU). Same look: domain-warped noise, a band of glow, a dawn horizon and a vignette.
 */
const LIGHT = Skia.RuntimeEffect.Make(`
uniform float2 uRes;
uniform float uT, uPhase, uDark, uEnergy, uGlow, uGlowY, uGlowW, uSharp, uHor, uLine, uDawn, uCool;
uniform float3 uC0, uC1, uC2, uC3;
float hash(float2 p){ float3 p3 = fract(float3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(float2 p){ float2 i = floor(p), f = fract(p); float2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + float2(1., 0.)), u.x), mix(hash(i + float2(0., 1.)), hash(i + float2(1., 1.)), u.x), u.y); }
float fbm(float2 p){ float v = 0., a = .5; float2x2 M = float2x2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++){ v += a * noise(p); p = M * p + float2(3.1, 1.7); a *= .5; } return v; }
float sq(float x){ return x * x; }
half4 main(float2 pos){
  float2 uv = float2(pos.x / uRes.x, 1. - pos.y / uRes.y);
  float2 p = (uv - .5) * float2(uRes.x / uRes.y, 1.);
  float ry = p.y + .5, t = uPhase;
  float2 q = p * 2.2;
  float2 a = float2(fbm(q + float2(0., t * .6)), fbm(q + float2(5.2, 1.3) - float2(t * .4, 0.)));
  float w = 1.1 + 2.4 * uEnergy;
  float2 b = float2(fbm(q + w * a + float2(1.7, 9.2) + t * .25), fbm(q + w * a + float2(8.3, 2.8) - t * .2));
  float n = fbm(q + w * b);
  float breath = 1. + .3 * sin(uT * .8);
  float band = exp(-sq((ry - uGlowY) / max(uGlowW, .02)));
  float aur = smoothstep(mix(.30, .53, uSharp), mix(.80, .58, uSharp), n);
  float ridge = uSharp * exp(-sq((n - .56) * 55.));
  float light = (aur * .85 + n * .15) * mix(.25, 1., band) * uGlow * breath + ridge * band * .7 * uGlow;
  float3 base = mix(uC0, uC1, clamp(n * 1.3 - .2, 0., 1.) * (1. - uDark * .7));
  float3 gc = mix(uC2, float3(.62, .80, 1.), uCool * .55);
  float3 col = base + gc * light * .55 * (1. - uDark * .45);
  col *= 1. - uDark * .35;
  float hd = ry - uHor;
  col += mix(uC2, uC3, uDawn) * (exp(-abs(hd) * 140.) * .9 + exp(-abs(hd) * 14.) * .22) * uLine * breath * .8;
  float sunY = uHor - .1 + .16 * uDawn; float2 sp = float2(p.x * .9, ry - sunY); float sd = dot(sp, sp);
  float3 dawn = col * .7 + uC3 * (exp(-sd * 12.) * .3 + exp(-sd * 70.) * .25) + uC3 * aur * band * .12;
  col = mix(col, dawn, uDawn);
  col *= 1. - .3 * pow(length(p * float2(1.1, .85)), 2.2);
  col *= mix(1., .55, smoothstep(.55, .05, ry));
  col += (hash(pos * 3. + fract(uT * 7.) * 91.) - .5) / 160.;
  return half4(half3(clamp(col, 0., 1.)), 1.);
}`)!;

type Key = 'dark' | 'energy' | 'glow' | 'glowY' | 'glowW' | 'sharp' | 'hor' | 'line' | 'dawn' | 'cool';

/** The calm resting light of the app's screens: a band of teal near the top, little movement. */
const REST: Record<Key, number> = { dark: 0.3, energy: 0.3, glow: 0.62, glowY: 0.8, glowW: 0.24, sharp: 0.25, hor: 0.3, line: 0, dawn: 0, cool: 0.2 };

type Uniforms = Record<string, number | number[]>;

const [C0, C1, C2, C3] = LIGHT_PALETTE.map((c) => [c[0], c[1], c[2]]);

function uniformsOf(w: number, h: number, L: Record<Key, number>, clock: number, phase: number): Uniforms {
  'worklet';
  return {
    uRes: [w, h],
    uT: clock,
    uPhase: phase,
    uDark: L.dark,
    uEnergy: L.energy,
    uGlow: L.glow,
    uGlowY: L.glowY,
    uGlowW: L.glowW,
    uSharp: L.sharp,
    uHor: L.hor,
    uLine: L.line,
    uDawn: L.dawn,
    uCool: L.cool,
    uC0: C0,
    uC1: C1,
    uC2: C2,
    uC3: C3,
  };
}

/** One light field's state on the UI thread. */
interface UiLight {
  light: Record<Key, number>;
  clock: number;
  phase: number;
  /** The beat of the last drawing (see beatOf). */
  beat: number;
  draws: number;
}
declare global {
  var __trueLights: Record<number, UiLight> | undefined;
}

let nextId = 1;

function uiLight(id: number): UiLight {
  'worklet';
  globalThis.__trueLights = globalThis.__trueLights ?? {};
  let u = globalThis.__trueLights[id];
  if (!u) {
    u = { light: { ...REST }, clock: 0, phase: Math.random() * 40, beat: -1, draws: 0 };
    globalThis.__trueLights[id] = u;
  }
  return u;
}

/**
 * The Living light behind a screen: the intro's moving field, drawn by the GPU. `low` (0–1) dims
 * and cools it as the day's time runs out, `warm` (0–1, decays by itself) flares it after an earn,
 * and `scroll` (points) settles it as the page moves down. `spot` (0–1) is how low the glow sits,
 * so each tab has its own light. `tint` shifts it for a time of day: `dawn` warms it, `cool` cools
 * it, `glow` brightens it (each 0–1, added to the resting light). Paused while `active` is false.
 */
export function LightField({
  active,
  low = 0,
  warm,
  scroll,
  spot = 0.8,
  tint,
}: {
  active: boolean;
  low?: number;
  warm?: SharedValue<number>;
  scroll?: SharedValue<number>;
  spot?: number;
  tint?: { dawn?: number; cool?: number; glow?: number };
}) {
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [id] = useState(() => nextId++);
  // The canvas is drawn a third of the screen's size and scaled up by its view.
  const w = Math.ceil(width / PIXEL);
  const h = Math.ceil(height / PIXEL);
  const size = useSharedValue([w, h]);
  const lowSv = useSharedValue(low);
  const spotSv = useSharedValue(spot);
  const tintSv = useSharedValue([tint?.dawn ?? 0, tint?.cool ?? 0, tint?.glow ?? 0]);
  const uniforms = useSharedValue<Uniforms>(uniformsOf(w, h, { ...REST, glowY: spot }, 0, 0));
  const shown = useSharedValue(0);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  useEffect(() => {
    lowSv.set(low);
    spotSv.set(spot);
    tintSv.set([tint?.dawn ?? 0, tint?.cool ?? 0, tint?.glow ?? 0]);
    size.set([w, h]);
  }, [low, spot, tint?.dawn, tint?.cool, tint?.glow, w, h, lowSv, spotSv, tintSv, size]);

  useEffect(() => {
    return () => {
      runOnUI((i: number) => {
        'worklet';
        if (globalThis.__trueLights) delete globalThis.__trueLights[i];
      })(id);
    };
  }, [id]);

  const frame = useFrameCallback((info) => {
    'worklet';
    const u = uiLight(id);
    const dt = Math.min(0.05, info.timeSincePreviousFrame == null ? 1 / 60 : info.timeSincePreviousFrame / 1000);
    const wm = warm ? warm.value : 0;
    const sc = scroll ? Math.min(1, Math.max(0, scroll.value) / 900) : 0;
    const lo = lowSv.value;
    const [td, tc, tg] = tintSv.value;
    const L = u.light;
    const k = reduce ? 1 : 1 - Math.exp(-dt * 3);
    L.dark += (0.3 + 0.3 * lo + 0.12 * sc - L.dark) * k;
    L.energy += (0.3 + 0.35 * wm - L.energy) * k;
    L.glow += (0.62 - 0.14 * sc + 0.25 * wm + tg - L.glow) * k;
    L.glowY += (spotSv.value - 0.3 * sc - L.glowY) * k;
    L.dawn += (Math.min(1, 0.55 * wm + td) - L.dawn) * k;
    L.cool += (0.2 + 0.4 * lo + tc - L.cool) * k;
    if (!reduce) {
      u.clock += dt;
      u.phase += dt * 0.04 * (1 + L.energy * 1.6);
    }
    // Drawn on the shared beat, not per frame: 90 and 120 Hz screens don't draw it more often, and
    // it redraws on the same frames as the dots, so the screen is put together once per beat.
    const beat = beatOf(info.timestamp, PER_SECOND);
    if (beat === u.beat) return;
    u.beat = beat;
    const [sw, sh] = size.value;
    uniforms.set(uniformsOf(sw, sh, L, u.clock, u.phase));
    u.draws++;
    if (u.draws === 2) shown.set(withTiming(1, { duration: reduce ? 0 : 450 }));
  }, false);

  // With reduced motion the field is drawn a few times to settle, then holds still.
  useEffect(() => {
    frame.setActive(active);
    if (!active || !reduce) return;
    const t = setTimeout(() => frame.setActive(false), 600);
    return () => clearTimeout(t);
  }, [active, reduce, frame]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: orb.bg }]} />
      <Animated.View style={[StyleSheet.absoluteFill, fade]}>
        <Canvas
          opaque
          // A TextureView on Android, so the view's scale and fade apply to it.
          android={{ surfaceType: 'TextureView' }}
          style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transformOrigin: 'top left', transform: [{ scale: PIXEL }] }}
        >
          <Fill>
            <Shader source={LIGHT} uniforms={uniforms} />
          </Fill>
        </Canvas>
      </Animated.View>
    </View>
  );
}
