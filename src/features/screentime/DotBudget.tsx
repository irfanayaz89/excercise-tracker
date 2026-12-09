import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { fadeIn } from '@/ui/Stagger';
import { budgetDots, formatMin, type DayBudget } from '@/screentime/summary';
import { Body } from '@/ui/primitives';
import { usePalette } from '@/ui/palette';
import { space, type } from '@/ui/theme';

const COLUMNS = 20;

/**
 * Today's screen time as dots, one a minute: used minutes scattered out of line, free minutes
 * left in chalk, earned minutes left in the accent. The core loop in one picture: scrolling
 * scatters dots, reps add yellow ones.
 */
export function DotBudget({ budget }: { budget: DayBudget }) {
  const c = usePalette();
  const { per, dots } = useMemo(() => budgetDots(budget), [budget]);
  const firstEarned = Math.max(0, dots.indexOf('earned'));
  const fill = { used: c.line, free: c.chalk, earned: c.vial } as const;
  const label =
    `${formatMin(budget.left)} left of ${formatMin(budget.total)} today: ${formatMin(budget.used)} used` +
    (budget.earned > 0 ? `, ${formatMin(budget.earned)} earned` : '');
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.grid} accessible accessibilityRole="image" accessibilityLabel={label}>
        {dots.map((d, i) => (
          <View key={i} style={styles.cell}>
            <Animated.View
              // Earned minutes arrive one by one, the newest last (respects reduced motion).
              entering={
                d === 'earned'
                  ? fadeIn(Math.min(40, i - firstEarned) * 18)
                  : undefined
              }
              style={[
                styles.dot,
                { backgroundColor: fill[d] },
                // Used minutes sit out of line: the noise.
                d === 'used' && { transform: [{ translateY: ((i * 13) % 9) - 4 }] },
              ]}
            />
          </View>
        ))}
      </View>
      <Body tone="muted" size={type.caption} accessible={false}>
        {`${per === 1 ? 'A dot a minute' : `A dot per ${per} minutes`}: ${formatMin(budget.free)} free${
          budget.earned > 0 ? `, ${formatMin(budget.earned)} earned` : ''
        }, ${formatMin(budget.used)} used.`}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 9 },
  cell: { width: `${100 / COLUMNS}%`, alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
