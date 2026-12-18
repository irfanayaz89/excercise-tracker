import { Canvas, createPicture, PaintStyle, Picture, Skia, TileMode, type SkCanvas, type SkPaint } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { flush, TEAL, useTime } from '@/features/living/dots';
import { cardDots, clockDots, phoneModel, type PhoneKind } from './phoneModel';
import { buildScene } from './scene';

export { PHASE, type Phase } from './scene';

/**
 * The Vault's phone, in dots, drawn on the UI thread: your own phone's lock screen, which is pulled
 * into the camera cut-out as the vault starts, then the phone turns over and lies face down. Its rim
 * is the timer: one dot lights for each bit of time you stay. Picked up, it lifts and leaves a small
 * amber tick. At the end it buzzes, turns face up and the lock screen pours back out.
 */

export interface VaultMotion {
  phase: SharedValue<number>;
  /** Clock time (s) the phase began. */
  since: SharedValue<number>;
  /** Clock time the phone was last laid down (the ripple), and last picked up. */
  downAt: SharedValue<number>;
  pickAt: SharedValue<number>;
  /** How much of the time is used (0–1). */
  used: SharedValue<number>;
  /** Clock time a quarter's wave began running round the rim. */
  waveAt: SharedValue<number>;
  pickups: SharedValue<number>;
  /** 1 while the phone is picked up during the vault. */
  up: SharedValue<number>;
  /** 0–1, glided: the phone tips back while you're asked whether to end. */
  tilt: SharedValue<number>;
}

interface Kit {
  glow: SkPaint;
  slab: SkPaint;
}
declare global {
  var __vaultKit: Kit | undefined;
}
/** Paints made once on the UI thread: a teal glow (a unit circle, scaled where it's drawn) and the glass slab. */
function kit(): Kit {
  'worklet';
  let k = globalThis.__vaultKit;
  if (!k) {
    const glow = Skia.Paint();
    glow.setAntiAlias(true);
    glow.setShader(
      Skia.Shader.MakeRadialGradient(
        { x: 0, y: 0 },
        1,
        [Skia.Color(`rgba(${TEAL},1)`), Skia.Color(`rgba(${TEAL},1)`), Skia.Color(`rgba(${TEAL},0)`)],
        [0, 0.17, 1],
        TileMode.Clamp,
      ),
    );
    const slab = Skia.Paint();
    slab.setAntiAlias(true);
    slab.setStyle(PaintStyle.Fill);
    slab.setColor(Skia.Color('rgba(3,5,10,0.62)'));
    k = globalThis.__vaultKit = { glow, slab };
  }
  return k;
}

function glowAt(canvas: SkCanvas, x: number, y: number, r: number, a: number) {
  'worklet';
  if (a <= 0.005 || r <= 0) return;
  const { glow } = kit();
  glow.setAlphaf(Math.min(1, a));
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(r, r);
  canvas.drawCircle(0, 0, 1, glow);
  canvas.restore();
}

export function VaultPhone({
  width,
  height,
  kind,
  clock,
  still,
  m,
}: {
  width: number;
  height: number;
  kind: PhoneKind;
  /** The lock screen's clock, "09:41". */
  clock: string;
  /** Reduced motion: every change is shown at its end, nothing drifts. */
  still: boolean;
  m: VaultMotion;
}) {
  const t = useTime();
  const M = useMemo(() => phoneModel(kind), [kind]);
  const clockPts = useMemo(() => clockDots(clock, -M.H / 2 + 62, 3.5), [clock, M.H]);
  const cards = useMemo(() => [0, 1, 2, 3, 4].map((a) => cardDots(M.W, a)), [M.W]);

  const picture = useDerivedValue(() => {
    const out = buildScene(M, clockPts, cards, {
      width,
      height,
      time: t.value,
      phase: m.phase.value,
      since: m.since.value,
      downAt: m.downAt.value,
      pickAt: m.pickAt.value,
      waveAt: m.waveAt.value,
      used: m.used.value,
      pickups: m.pickups.value,
      up: m.up.value,
      tilt: m.tilt.value,
      still,
    });
    return createPicture((canvas) => {
      const { glows, slab } = out;
      for (let i = 0; i < glows.length; i += 5) if (glows[i + 4] === 0) glowAt(canvas, glows[i], glows[i + 1], glows[i + 2], glows[i + 3]);
      // The body: a dark glass slab under the dots, so it reads as a solid thing on the light.
      if (slab.length >= 6) {
        const path = Skia.PathBuilder.Make();
        path.moveTo(slab[0], slab[1]);
        for (let i = 2; i < slab.length; i += 2) path.lineTo(slab[i], slab[i + 1]);
        path.close();
        canvas.drawPath(path.build(), kit().slab);
      }
      for (let i = 0; i < glows.length; i += 5) if (glows[i + 4] === 1) glowAt(canvas, glows[i], glows[i + 1], glows[i + 2], glows[i + 3]);
      flush(canvas, out.b);
    });
  });

  return (
    <Canvas style={{ width, height }} accessible={false} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  );
}
