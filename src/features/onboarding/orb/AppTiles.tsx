import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { APP_KINDS, TILE_FIELDS } from './scene';
import { orb } from './theme';

type Kind = (typeof APP_KINDS)[number];

/** Generic app icons (no brands): the kinds of apps that eat the day. */
function Icon({ kind, color }: { kind: Kind; color: string }) {
  const p = { stroke: color, strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24">
      {kind === 'social' && (
        <>
          <Rect x={3.5} y={3.5} width={17} height={17} rx={5} {...p} />
          <Circle cx={12} cy={12} r={3.8} {...p} />
          <Circle cx={17} cy={7} r={0.6} fill={color} />
        </>
      )}
      {kind === 'video' && (
        <>
          <Rect x={2.5} y={5} width={19} height={14} rx={4} {...p} />
          <Path d="M10.2 9.2v5.6l4.8-2.8z" fill={color} />
        </>
      )}
      {kind === 'chat' && <Path d="M20 11.5a8 7.5 0 0 1-11.3 6.8L4 19.5l1.3-3.7A7.4 7 0 0 1 4 11.5a8 7.5 0 0 1 16 0z" {...p} />}
      {kind === 'music' && (
        <>
          <Path d="M9 17.5V6l10.5-2v11.5" {...p} />
          <Circle cx={6.5} cy={17.5} r={2.5} {...p} />
          <Circle cx={17} cy={15.5} r={2.5} {...p} />
        </>
      )}
      {kind === 'likes' && <Path d="M12 19.5s-7.5-4.6-7.5-10.1A4.2 4.2 0 0 1 12 6.9a4.2 4.2 0 0 1 7.5 2.5c0 5.5-7.5 10.1-7.5 10.1z" {...p} />}
      {kind === 'games' && (
        <>
          <Rect x={2.5} y={7} width={19} height={11} rx={5.5} {...p} />
          <Path d="M7.5 10.5v4M5.5 12.5h4" {...p} />
          <Circle cx={15.5} cy={11.5} r={0.9} fill={color} />
          <Circle cx={17.6} cy={13.8} r={0.9} fill={color} />
        </>
      )}
      {kind === 'shop' && (
        <>
          <Path d="M5.5 8h13l-1 12h-11z" {...p} />
          <Path d="M9 10V6.5a3 3 0 0 1 6 0V10" {...p} />
        </>
      )}
    </Svg>
  );
}

function Tile({ i, kind, data, behind }: { i: number; kind: Kind; data: SharedValue<number[]>; behind: boolean }) {
  const o = i * TILE_FIELDS;
  const pos = useAnimatedStyle(() => {
    const d = data.value;
    const show = (d[o + 4] === 1) === behind;
    return {
      opacity: show ? d[o + 3] : 0,
      transform: [{ translateX: d[o] - 23 }, { translateY: d[o + 1] - 23 }, { scale: d[o + 2] }],
    };
  });
  const lit = useAnimatedStyle(() => ({ opacity: data.value[o + 5] }));
  return (
    <Animated.View style={[styles.tile, pos]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.lit, lit]} />
      <Icon kind={kind} color={orb.ink2} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, lit]}>
        <Icon kind={kind} color={orb.acc} />
      </Animated.View>
    </Animated.View>
  );
}

/** One layer of the orbiting apps: the ones behind the shape, or the ones in front of it. */
export function AppTiles({ data, behind, height }: { data: SharedValue<number[]>; behind: boolean; height: number }) {
  return (
    <View pointerEvents="none" style={[styles.layer, { height }]}>
      {APP_KINDS.map((k, i) => (
        <Tile key={k} i={i} kind={k} data={data} behind={behind} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0 },
  tile: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: orb.line2,
    backgroundImage: `linear-gradient(180deg, ${orb.surf2}, ${orb.surf})`,
    backgroundColor: 'rgba(8,12,20,0.55)',
    boxShadow: `inset 0 1px 0 ${orb.spec}, 0 14px 28px -14px rgba(0,0,0,0.7)`,
  },
  lit: {
    borderRadius: 14,
    borderWidth: 1,
    margin: -1,
    borderColor: 'rgba(79,216,194,0.55)',
    boxShadow: '0 0 22px -6px #4FD8C2',
  },
  center: { alignItems: 'center', justifyContent: 'center' },
});
