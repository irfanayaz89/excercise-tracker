import { router, useFocusEffect } from 'expo-router';
import { BackPill, useTopPad } from '@/ui/StepChrome';
import type { File } from 'expo-file-system';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteRecording, listRecordings, shareRecording } from '@/session/recordings';
import type { Difficulty } from '@/engine/difficulty';
import type { PhoneOrientation } from '@/engine/types';
import { deleteAllSessions } from '@/storage/history';
import { GlowScroll } from '@/features/today/Surfaces';
import { useProfile } from '@/storage/profile';
import { useSettings, type Experience, type Settings } from '@/storage/settings';
import { Body, Display, Label, LinkText, Mono, Rule, Strong } from '@/ui/primitives';
import { ChoiceRow, LinkRow, Section, ToggleRow } from '@/ui/rows';
import { useScreenTime } from '@/screentime/store';
import { applyTheme, color, scheme, space, themePref, type, type ThemePref } from '@/ui/theme';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const [s, update] = useSettings();
  const [, setProfile] = useProfile();
  const screenTime = useScreenTime();
  const [recs, setRecs] = useState<File[]>([]);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [devOpen, setDevOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(themePref);

  useFocusEffect(
    useCallback(() => {
      setRecs(listRecordings());
    }, []),
  );

  return (
    <GlowScroll contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: insets.bottom + space.huge }]}>
      <View style={styles.header}>
        <Display size={type.stat}>Settings</Display>
        <BackPill label="Done" onPress={() => router.back()} />
      </View>

      <Section title="Your set">
        <LinkRow
          label="Your goal and plan"
          hint="Change your aim, body details or goal and see the plan again. Your weigh-ins are kept."
          onPress={() => router.push({ pathname: '/welcome', params: { redo: '1' } })}
        />
        <ChoiceRow
          label="Daily target"
          hint="Reps count push-ups, pull-ups and crunches; plank time counts both planks. Home shows how far you are."
          value={s.dailyGoal}
          options={[
            ['none', 'None'],
            ['light', 'Light'],
            ['regular', 'Regular'],
            ['serious', 'Serious'],
          ]}
          onChange={(v) => update({ dailyGoal: v as Settings['dailyGoal'] })}
        />
        <ChoiceRow
          label="Help level"
          hint="Guided explains each step, shows a setup guide before every set and speaks full instructions. Quick keeps screens and cues short."
          value={s.experience ?? 'guided'}
          options={[
            ['guided', 'Guided'],
            ['quick', 'Quick'],
          ]}
          onChange={(v) => update({ experience: v as Experience })}
        />
        <ChoiceRow
          label="Difficulty"
          hint="Easy counts push-ups and times planks with a relaxed setup. Medium adds main form checks. Hard is the strict standard."
          value={s.difficulty}
          options={[
            ['easy', 'Easy'],
            ['medium', 'Medium'],
            ['hard', 'Hard'],
          ]}
          onChange={(v) => update({ difficulty: v as Difficulty })}
        />
        <ChoiceRow
          label="Phone orientation"
          hint="Landscape: 1.5–2 m away, fits your body best. Portrait: 2.5–3 m away, for tight spots or if your phone stand only holds it upright."
          value={s.orientation}
          options={[
            ['landscape', 'Landscape'],
            ['portrait', 'Portrait'],
          ]}
          onChange={(v) => update({ orientation: v as PhoneOrientation })}
        />
      </Section>

      {screenTime.availability !== 'unsupported' || screenTime.meta.setUp ? (
        <Section title="Screen time">
          <LinkRow
            label="Screen time"
            hint="Block apps during lock times and after a daily limit; earn time back with exercise."
            value={screenTime.meta.setUp ? 'On' : 'Off'}
            onPress={() => router.push(screenTime.meta.setUp ? '/screen-time' : '/screen-time/setup')}
          />
        </Section>
      ) : null}

      <Section title="Look">
        <ChoiceRow
          label="Theme"
          hint={`Now ${scheme === 'light' ? 'light' : 'dark'}. Workouts and focus keep their own look either way.`}
          value={theme}
          options={[
            ['system', 'Match phone'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ]}
          onChange={(v) => {
            setTheme(v as ThemePref);
            // Restarts the app into the new look (about a second) and comes back here.
            void applyTheme(v as ThemePref, '/settings');
          }}
        />
      </Section>

      <Section title="Camera">
        <ChoiceRow
          label="Which camera"
          hint="Front lets you glance at the screen. Back is sharper in low light."
          value={s.camera}
          options={[
            ['front', 'Front'],
            ['back', 'Back'],
          ]}
          onChange={(v) => update({ camera: v as Settings['camera'] })}
        />
        <ToggleRow
          label="Rotation lock reminder"
          hint="Before a landscape set, reminds you to turn off Rotation Lock (iPhone) or turn on Auto-rotate (Android). With it on, the camera picture can arrive upside down and tracking suffers."
          value={s.rotationReminder}
          onChange={(v) => update({ rotationReminder: v })}
        />
        <ToggleRow
          label="Real-person check"
          hint="Pauses the set when the camera seems to be watching a video on a screen instead of you, and does not count those seconds. Uses depth on iPhones that have it; on other phones it catches a screen held up to the camera."
          value={s.realPersonCheck}
          onChange={(v) => update({ realPersonCheck: v })}
        />
      </Section>

      <Section title="Coaching">
        <ToggleRow
          label="Voice coach"
          hint="Spoken cues. The phone is 2 m away, so this is how feedback reaches you."
          value={s.voice}
          onChange={(v) => update({ voice: v })}
        />
        <ToggleRow
          label="Count out loud"
          hint="Say the number after every rep."
          value={s.countAloud}
          disabled={!s.voice}
          onChange={(v) => update({ countAloud: v })}
        />
        <ToggleRow
          label="Allow knees down"
          hint="Count knee push-ups and knee planks instead of asking you to straighten your legs. Easy always allows them."
          value={s.allowKneeling}
          onChange={(v) => update({ allowKneeling: v })}
        />
      </Section>

      <Section title="Planks">
        <ToggleRow
          label="Test mode"
          hint="For a max-hold test: a plank or side plank ends at the first real form break. Off, the clock just pauses until you fix your form."
          value={s.plankTestMode}
          onChange={(v) => update({ plankTestMode: v })}
        />
      </Section>

      <Section title="Your data">
        <View style={styles.dataPad}>
          <Body tone="muted" size={type.note}>
            Sets, your goal, weigh-ins and health answers are stored only on this phone. Screen time rules are kept separately, under Screen
            time.
          </Body>
          <Pressable
            accessibilityRole="button"
            style={{ minHeight: 44, justifyContent: 'center' }}
            onPress={() =>
              Alert.alert(
                'Delete your workout data?',
                'This deletes every saved set, your goal, your weigh-ins and your health answers from this phone. It can’t be undone.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                      deleteAllSessions();
                      setProfile(null);
                      update({ safety: [], focus: [] });
                      router.dismissTo('/');
                    },
                  },
                ],
              )
            }
          >
            <Strong tone="fault">Delete my workout data</Strong>
          </Pressable>
        </View>
      </Section>

      {/* Tracking model and tuning tools are for testing the counting, not for everyday use: one row, closed. */}
      {devOpen || s.showTracking || s.recordForTuning || s.model !== 'auto' ? (
        <Section title="Developer">
          <ChoiceRow
            label="Tracking model"
            hint="Auto uses the accurate model and switches to the light one if your phone is too slow."
            value={s.model}
            options={[
              ['auto', 'Auto'],
              ['full', 'Accurate'],
              ['lite', 'Light'],
            ]}
            onChange={(v) => update({ model: v as Settings['model'] })}
          />

          <ToggleRow
            label="Show tracking details"
            hint="Frame rate, model speed and live joint angles on the set screen."
            value={s.showTracking}
            onChange={(v) => update({ showTracking: v })}
          />
          <ToggleRow
            label="Record sets for tuning"
            hint="Saves body points (never video) from each set so miscounts can be replayed and fixed."
            value={s.recordForTuning}
            onChange={(v) => update({ recordForTuning: v })}
          />
          {recs.length > 0 && (
            <View style={styles.recs}>
              {recs.slice(0, 20).map((f, i) => (
                <View key={f.uri}>
                  {i > 0 && <Rule />}
                  <View style={styles.recRow}>
                    <Mono size={type.small} style={{ flex: 1 }} numberOfLines={1}>
                      {f.name.replace('set-', '').replace('.json', '')}
                    </Mono>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Share recording ${f.name}`}
                      hitSlop={8}
                      onPress={() => void shareRecording(f)}
                    >
                      <LinkText>Share</LinkText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={pendingDelete === f.uri ? `Confirm delete recording ${f.name}` : `Delete recording ${f.name}`}
                      hitSlop={8}
                      onPress={() => {
                        if (pendingDelete !== f.uri) {
                          setPendingDelete(f.uri);
                          return;
                        }
                        deleteRecording(f);
                        setPendingDelete(null);
                        setRecs(listRecordings());
                      }}
                    >
                      <Label tone={pendingDelete === f.uri ? 'fault' : 'muted'}>
                        {pendingDelete === f.uri ? 'Tap to delete' : 'Delete'}
                      </Label>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Section>
      ) : (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setDevOpen(true)} style={styles.devRow}>
          <LinkText tone="muted">Developer options ›</LinkText>
        </Pressable>
      )}

      <Body tone="muted" size={type.caption}>
        Video is processed on this phone and never stored or uploaded.
      </Body>
    </GlowScroll>
  );
}

const styles = StyleSheet.create({
  // Like the other rows: text never touches the card's edge.
  dataPad: { padding: space.lg, gap: space.md },
  devRow: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  page: { paddingHorizontal: space.xl, gap: space.xxl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  recs: { margin: space.md, borderRadius: 22, borderWidth: 1, borderColor: color.glassLine, backgroundColor: color.glass },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.md, paddingVertical: space.sm },
});
