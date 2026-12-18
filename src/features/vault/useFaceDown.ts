import { DeviceMotion } from 'expo-sensors';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { downness, nextPose, POSE_START, type Pose } from './pose';

/**
 * Whether the phone is lying face down, from the motion sensor, while `enabled`. `onPose` is called
 * each time the pose that counts changes. Without a sensor (or without motion access) the pose stays
 * "unknown" and the Vault offers buttons instead.
 */
export function useFaceDown(enabled: boolean, onPose?: (p: Pose) => void): { pose: Pose; sensing: boolean } {
  const [pose, setPose] = useState<Pose>('unknown');
  const [sensing, setSensing] = useState(false);
  const cb = useRef(onPose);
  useLayoutEffect(() => {
    cb.current = onPose;
  });

  useEffect(() => {
    if (!enabled) return;
    let sub: { remove(): void } | null = null;
    let cancelled = false;
    let state = POSE_START;
    (async () => {
      try {
        if (!(await DeviceMotion.isAvailableAsync())) return;
        const perm = await DeviceMotion.getPermissionsAsync();
        // Android's motion sensors need no permission (expo-sensors would ask for "physical activity", which isn't needed).
        const granted =
          Platform.OS === 'android' || perm.granted || (perm.canAskAgain && (await DeviceMotion.requestPermissionsAsync()).granted);
        if (!granted || cancelled) return;
        DeviceMotion.setUpdateInterval(150);
        sub = DeviceMotion.addListener((m) => {
          const g = m.accelerationIncludingGravity;
          if (!g) return;
          const next = nextPose(state, downness(g.z), Date.now());
          if (next.pose !== state.pose) {
            setPose(next.pose);
            cb.current?.(next.pose);
          }
          state = next;
        });
        setSensing(true);
      } catch {
        // No sensor: the Vault falls back to buttons.
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
      setSensing(false);
    };
  }, [enabled]);

  return { pose, sensing };
}
