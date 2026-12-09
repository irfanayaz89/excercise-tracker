import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export type TabIconName = 'today' | 'train' | 'stats' | 'focus';

/**
 * The tab icons for Android's glass bar, drawn to read like iPhone's: a sun, a figure in a lunge,
 * three rising bars and a crescent moon, outlined and filled in when the tab is open. iPhone keeps
 * Apple's own SF Symbols (their licence keeps them on Apple platforms), so these are our own
 * drawings in the same simple shapes, on a 24-point grid.
 */
export function TabIcon({ name, selected, color, size = 24 }: { name: TabIconName; selected: boolean; color: string; size?: number }) {
  const stroke = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const fill = selected ? color : 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {name === 'today' && (
        <>
          <Circle cx={12} cy={12} r={4.2} fill={fill} {...stroke} />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4;
            return (
              <Line
                key={i}
                x1={12 + Math.cos(a) * 7.2}
                y1={12 + Math.sin(a) * 7.2}
                x2={12 + Math.cos(a) * 9.8}
                y2={12 + Math.sin(a) * 9.8}
                {...stroke}
              />
            );
          })}
        </>
      )}
      {name === 'train' && (
        <>
          <Circle cx={12.6} cy={3.9} r={2.1} fill={color} />
          {/* Upright body, front knee over the foot, back knee low: a lunge. */}
          <Path d="M12.2 7.4 L11.2 13" {...stroke} strokeWidth={2.4} fill="none" />
          <Path d="M12 8.6 L15 11.4" {...stroke} strokeWidth={2.1} fill="none" />
          <Path d="M11.2 13 L15.6 13.6 L15.8 19.6 L17.4 19.6" {...stroke} strokeWidth={2.2} fill="none" />
          <Path d="M11.2 13 L8 17.4 L4.4 18.6" {...stroke} strokeWidth={2.2} fill="none" />
        </>
      )}
      {name === 'stats' && (
        <>
          <Rect x={3.2} y={12.2} width={4.4} height={8} rx={1.6} fill={fill} {...stroke} />
          <Rect x={9.8} y={8.2} width={4.4} height={12} rx={1.6} fill={fill} {...stroke} />
          <Rect x={16.4} y={4.2} width={4.4} height={16} rx={1.6} fill={fill} {...stroke} />
        </>
      )}
      {name === 'focus' && <Path d="M14.6 3.4 A8.8 8.8 0 1 0 20.6 15.2 A7.2 7.2 0 0 1 14.6 3.4 Z" fill={fill} {...stroke} />}
    </Svg>
  );
}
