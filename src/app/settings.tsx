import { goToFocus } from '@/ui/goToFocus';
import { router, useFocusEffect } from 'expo-router';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import type { File } from 'expo-file-system';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { deleteRecording, listRecordings, shareRecording } from '@/session/recordings';
import type { Difficulty } from '@/engine/difficulty';
import type { PhoneOrientation } from '@/engine/types';
import { deleteAllSessions } from '@/storage/history';
import { resetSkills } from '@/features/skills/store';
import { clearGhosts, hasGhosts } from '@/features/ghost/store';
import { clearPhotos } from '@/features/proof/photoStore';
import { GlowScroll } from '@/features/today/Surfaces';
import { useProfile } from '@/storage/profile';
import { useSettings, type Experience, type Settings } from '@/storage/settings';
import { Body, Display, Label, LinkText, Mono, Rule, Strong } from '@/ui/primitives';
import { ChoiceRow, LinkRow, Section, ToggleRow } from '@/ui/rows';
import { haptic } from '@/ui/haptics';
import { hourText, REMINDER_HOURS, useReminderSettings } from '@/features/reminders/useReminders';
import { reminderAccess, scheduledReminders, sendTestReminder } from '@/features/reminders/reminders';
import { FLIPS_EARNING_PER_DAY } from '@/screentime/earn';
import { FLIP_PUSHUPS } from '@/screentime/rules';
import { useScreenTime } from '@/screentime/store';
import { applyTheme, color, darkOnly, radius, scheme, space, switchTheme, themeName, themePref, type, type ThemePref } from '@/ui/theme';
import { THEME_NAMES, THEMES, type ThemeName } from '@/ui/themes';
import { Canvas, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia';

export default function SettingsScreen() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const [s, update] = useSettings();
  const [, setProfile] = useProfile();
  const screenTime = useScreenTime();
  const [recs, setRecs] = useState<File[]>([]);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [devOpen, setDevOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(themePref);
  const [ghosts, setGhosts] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setRecs(listRecordings());
      setGhosts(hasGhosts());
    }, []),
  );

  return (
    <GlowScroll
      contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}
      header={
        <View style={styles.header}>
          <Display size={type.stat}>Settings</Display>
          <BackPill label="Done" onPress={() => router.back()} />
        </View>
      }
    >
      <Section title="Your set">
        <LinkRow
          label="Your goal and plan"
          hint="Change your aim, body details or goal and see the plan again. Your weigh-ins are kept."
          onPress={() => router.push({ pathname: '/welcome', params: { redo: '1' } })}
        />
        <ChoiceRow
          label="Daily target"
          hint="Reps count push-ups, squats, pull-ups and crunches; plank time counts both planks. Today shows how far you are."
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
            onPress={() => (screenTime.meta.setUp ? goToFocus() : router.push('/screen-time/setup'))}
          />
        </Section>
      ) : null}

      <RemindersSection />

      <Section title="Look">
        <ThemePicker />
        {!darkOnly && (
        <ChoiceRow
          label="Light or dark"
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
        )}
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
          label="Proof photos"
          hint="Keeps one photo of each set, from its best rep, so its proof card can show you instead of a stick figure. Faces are blurred unless you choose otherwise. The photo stays on this phone, is deleted after a day, and only leaves it if you share the card."
          value={s.proofPhoto}
          onChange={(v) => {
            update({ proofPhoto: v });
            // Turned off: the photos already kept go too.
            if (!v) clearPhotos();
          }}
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
          label="Ghost race"
          hint="Race your best set at the same level: its count and stick figure run beside you, and pause when you pause. Backflips never race."
          value={s.ghostRace}
          onChange={(v) => update({ ghostRace: v })}
        />
        {ghosts && (
          <Pressable
            accessibilityRole="button"
            style={styles.inlineAction}
            onPress={() =>
              Alert.alert(
                'Forget your ghosts?',
                'Your best sets stay in your history. The next set at each level becomes the ghost to race.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Forget',
                    style: 'destructive',
                    onPress: () => {
                      haptic.warning();
                      clearGhosts();
                      setGhosts(false);
                    },
                  },
                ],
              )
            }
          >
            <LinkText>Forget my ghosts</LinkText>
          </Pressable>
        )}
        <ToggleRow
          label="Voice coach"
          hint="Spoken cues. The phone is 2 m away, so this is how feedback reaches you."
          value={s.voice}
          onChange={(v) => update({ voice: v })}
        />
        <ToggleRow
          label="Haptics"
          hint="Taps and buzzes when you press, pick and win. Your phone's own vibration setting still applies."
          value={s.haptics}
          onChange={(v) => {
            update({ haptics: v });
            // The row's own buzz came while haptics were still off: turning them on answers with one now.
            if (v) haptic.toggle(true);
          }}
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

      <Section title="Backflips">
        <ToggleRow
          label="Backflips (advanced)"
          hint={`For experienced athletes, 18 or older, who can already land a backflip on a soft surface with a spotter. A clean flip earns as much as ${FLIP_PUSHUPS} push-ups, up to ${FLIPS_EARNING_PER_DAY} flips a day.${
            screenTime.meta.flipDays > 0
              ? ` Backflip badge: ${screenTime.meta.flipDays} ${screenTime.meta.flipDays === 1 ? 'day' : 'days'} landed.`
              : ''
          }`}
          value={s.backflip.enabled}
          onChange={(v) => {
            if (!v) {
              update({
                backflip: { ...s.backflip, enabled: false },
                ...(s.exercise === 'backflip' ? { exercise: 'pushup' as const } : {}),
              });
              return;
            }
            // The safety check comes first, every time it's turned back on.
            router.push('/backflip-safety');
          }}
        />
        {s.backflip.enabled && (
          <ToggleRow
            label="Screen test"
            hint="Count flips from a video played on a TV, to try the tracking. The real-person check is off, and those sets never earn screen time or the badge."
            value={s.backflip.screenTest}
            onChange={(v) => update({ backflip: { ...s.backflip, screenTest: v } })}
          />
        )}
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
            Sets, skills, your goal, weigh-ins and health answers are stored only on this phone. Screen time rules are kept separately,
            under Screen time.
          </Body>
          <Pressable
            accessibilityRole="button"
            style={{ minHeight: 44, justifyContent: 'center' }}
            onPress={() =>
              Alert.alert(
                'Delete your workout data?',
                'This deletes every saved set, your skills, your goal, your weigh-ins and your health answers from this phone. It can’t be undone.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                      haptic.warning();
                      deleteAllSessions();
                      resetSkills();
                      clearPhotos();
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

          {__DEV__ && (
            <LinkRow
              label="Scheduled reminders"
              hint="Lists the reminders the phone will show (development builds only)."
              onPress={() =>
                void scheduledReminders().then((list) =>
                  Alert.alert(
                    `${list.length} scheduled`,
                    list.map((r) => `${r.at ? `about ${new Date(r.at).toLocaleString()}` : '?'}\n${r.title}: ${r.body}`).join('\n\n') || 'None',
                  ),
                )
              }
            />
          )}
          {__DEV__ && (
            <LinkRow
              label="Send a test reminder"
              hint="Shows the next reminder in 5 seconds. Leave the app to see it as a banner."
              onPress={() => void sendTestReminder()}
            />
          )}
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

/** A theme's gradient card in small, behind the preview's two lines of "text". */
function Swatch({ colors }: { colors: [string, string] }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size.w > 0 && (
        <Canvas style={{ width: size.w, height: size.h }}>
          <RoundedRect x={0} y={0} width={size.w} height={size.h} r={10}>
            <LinearGradient start={vec(0, 0)} end={vec(size.w, size.h)} colors={colors} />
          </RoundedRect>
        </Canvas>
      )}
    </View>
  );
}

/**
 * The two themes, each a small preview in its own colours. Each has its own intro, so switching
 * asks first, then restarts the app into the new theme's intro with blank answers. Sets, history
 * and screen time stay.
 */
function ThemePicker() {
  const [, update] = useSettings();
  const pick = (name: ThemeName) => {
    if (name === themeName) return;
    haptic.select();
    Alert.alert(
      `Switch to ${THEMES[name].title}?`,
      'Trueline restarts and plays the intro in the new theme, with fresh answers. Your sets, history and screen time stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch',
          onPress: () => {
            // No answers yet: Today sends the restarted app to the intro.
            update({ experience: null });
            void switchTheme(name);
          },
        },
      ],
    );
  };
  return (
    <View style={styles.themes}>
      <Strong size={type.note}>Theme</Strong>
      <View style={styles.themeGrid} accessibilityRole="radiogroup" accessibilityLabel="Theme">
        {THEME_NAMES.map((name) => {
          const t = THEMES[name];
          const p = scheme === 'light' ? t.light : t.dark;
          const on = themeName === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${t.title}: ${t.detail}`}
              accessibilityHint={on ? undefined : 'Restarts the app and plays the intro in this theme'}
              onPress={() => pick(name)}
              style={({ pressed }) => [
                styles.themeTile,
                { backgroundColor: p.ground, borderColor: on ? color.vialText : p.line },
                on && styles.themeTileOn,
                pressed && { transform: [{ scale: 0.97 }] },
              ]}
            >
              <View style={styles.themeCard}>
                <Swatch colors={p.feature} />
                <View style={[styles.themeBar, { backgroundColor: p.onFeature, width: '62%' }]} />
                <View style={[styles.themeBar, { backgroundColor: p.onFeatureMuted, width: '38%' }]} />
              </View>
              <View style={styles.themeFoot}>
                <View style={[styles.themeDot, { backgroundColor: p.vial }]} />
                <Body size={type.note} style={{ color: p.chalk, flex: 1 }} numberOfLines={1}>
                  {t.title}
                </Body>
              </View>
              <Body size={type.caption} style={{ color: p.muted }} numberOfLines={2}>
                {t.detail}
              </Body>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Like the other rows: text never touches the card's edge.
  // The group already pads its sides: only space above and below, so this text lines up with the rows'.
  dataPad: { paddingVertical: space.lg, gap: space.md },
  // A link under the row it belongs to, divided like the rows around it.
  inlineAction: { minHeight: 48, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  // The section already pads its sides, like every row in it.
  themes: { paddingTop: space.md, paddingBottom: space.lg, gap: space.md },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  themeTile: { width: '47%', flexGrow: 1, borderRadius: 18, borderWidth: 1, padding: space.md, gap: space.sm },
  themeTileOn: { borderWidth: 2 },
  themeCard: { height: 46, borderRadius: 10, padding: space.sm, gap: 5, justifyContent: 'center', overflow: 'hidden' },
  themeBar: { height: 5, borderRadius: radius.pill },
  themeFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  themeDot: { width: 12, height: 12, borderRadius: 6 },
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

/** One reminder a day, only on days without a set, at a time from the list. */
function RemindersSection() {
  const { reminders, setOn, setHour } = useReminderSettings();
  return (
    <Section title="Reminders">
      <ToggleRow
        label="Remind me to train"
        hint="One reminder a day at the time below, only on days without a set, and a word when your weekly streak needs a set. If you stop opening Trueline, they stop after three days."
        value={reminders.on}
        onChange={(v) => {
          // The first time, the reminders screen explains them before the phone's prompt.
          if (!v) return void setOn(false);
          void reminderAccess().then((a) => {
            if (a === 'granted') void setOn(true);
            else router.push('/reminders');
          });
        }}
      />
      {reminders.on && (
        <ChoiceRow
          label="Time"
          hint="Pick a time you're usually free to do a set."
          value={String(reminders.hour)}
          options={REMINDER_HOURS.map((h) => [String(h), hourText(h)] as [string, string])}
          onChange={(v) => setHour(Number(v))}
        />
      )}
    </Section>
  );
}
