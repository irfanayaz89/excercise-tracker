import { View } from 'react-native';
import { FOCUS_CHOICES, type FocusChoice } from '@/screentime/focus';
import { effectiveStrictness } from '@/screentime/rules';
import { setFocusBlockAll, setFocusChoice, useScreenTime } from '@/screentime/store';
import { Body, Chip, Label } from '@/ui/primitives';
import { space, type } from '@/ui/theme';

/**
 * Workout focus: block the Screen Time apps while this set runs (research guide §10.4).
 * Only shown once screen time is set up on a phone that supports it.
 */
export function FocusChooser() {
  const st = useScreenTime();
  if (!st.meta.setUp || st.availability === 'unsupported') return null;
  const choice = st.meta.focusChoice;
  const strict = effectiveStrictness(st.rules, st.now) === 'strict';
  const options: [FocusChoice | null, string][] = [
    [null, 'Off'],
    ['set', 'This set'],
    ...FOCUS_CHOICES.map((m) => [m, `${m} min`] as [FocusChoice, string]),
  ];
  const what = st.meta.focusBlockAll ? 'All apps except your always-allowed ones' : 'Your blocked apps';
  return (
    <View style={{ gap: space.sm }}>
      <Label>Focus</Label>
      <View style={chips}>
        {options.map(([v, l]) => (
          <Chip key={l} label={l} selected={choice === v} onPress={() => setFocusChoice(v)} />
        ))}
      </View>
      {choice !== null && (
        <View style={chips}>
          <Chip label="My blocked apps" selected={!st.meta.focusBlockAll} onPress={() => setFocusBlockAll(false)} />
          <Chip label="Everything" selected={st.meta.focusBlockAll} onPress={() => setFocusBlockAll(true)} />
        </View>
      )}
      <Body tone="muted" size={type.caption}>
        {choice === null
          ? 'Block your Screen Time apps while you train.'
          : choice === 'set'
            ? `${what} stay closed until the set ends (at most 1 hour)${strict ? '. Strict: leaving early doesn\u2019t end it' : ''}.`
            : `${what} stay closed for ${choice} minutes, even after the set${strict ? '. Strict: it can\u2019t be ended early' : ''}.`}
      </Body>
    </View>
  );
}

const chips = { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm } as const;
