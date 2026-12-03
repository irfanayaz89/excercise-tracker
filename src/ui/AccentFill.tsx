import { Canvas, LinearGradient, Rect, vec } from '@shopify/react-native-skia';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePalette } from './palette';

/**
 * The accent as a gradient, filling whatever it sits in: the first child of a highlighted or
 * selected surface (the Earn tile, a primary button, a chosen chip). Light at the top left, deeper
 * at the bottom right, with a faint sheen along the top so it reads as lit, not flat. The parent
 * keeps its own rounded corners and `overflow: 'hidden'`; text and icons come after it, on top.
 */
export function AccentFill() {
  const c = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size.w > 0 && (
        <Canvas style={{ width: size.w, height: size.h }}>
          <Rect x={0} y={0} width={size.w} height={size.h}>
            <LinearGradient start={vec(0, 0)} end={vec(size.w, size.h)} colors={c.vialGradient} />
          </Rect>
          <Rect x={0} y={0} width={size.w} height={size.h * 0.55}>
            <LinearGradient start={vec(0, 0)} end={vec(0, size.h * 0.55)} colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} />
          </Rect>
        </Canvas>
      )}
    </View>
  );
}
