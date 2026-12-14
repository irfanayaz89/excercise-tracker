import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Anybody Black at five widths, cut from the variable font (assets/fonts): the number squeezes
 * through them as you go down and spreads back as you press up. It stays Anybody in every theme:
 * the live count is read from the floor.
 */
const WIDTHS = ['AnybodyBlack55', 'AnybodyBlack80', 'AnybodyBlack105', 'AnybodyBlack130', 'AnybodyWideBlack'] as const;
/** One rep: wide → narrow → wide, a frame every 45 ms (about a quarter of a second). */
const REP = [3, 2, 0, 1, 2, 3, 4];
const FRAME_MS = 45;

/**
 * A big number that moves like a body: each time `bump` changes it squeezes narrow and springs
 * back wide, like a rep going down and pressing up. With reduced motion it stays wide and still.
 */
export function StretchNumber({ value, size, color, bump }: { value: string; size: number; color: string; bump: number }) {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(WIDTHS.length - 1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    if (reduce || bump === 0) return;
    timers.current.forEach(clearTimeout);
    timers.current = REP.map((s, i) => setTimeout(() => setStep(s), i * FRAME_MS));
    return () => timers.current.forEach(clearTimeout);
  }, [bump, reduce]);

  return (
    <Text
      maxFontSizeMultiplier={1}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={{
        fontFamily: WIDTHS[reduce ? WIDTHS.length - 1 : step],
        fontSize: size,
        lineHeight: Math.round(size * 1.05),
        color,
        textAlign: 'center',
      }}
    >
      {value}
    </Text>
  );
}
