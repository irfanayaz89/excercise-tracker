import { router, useLocalSearchParams } from 'expo-router';
import { Step } from '@/ui/NumberField';
import { Glass, GlowScroll } from '@/features/today/Surfaces';
import { earnBoost, PATHS, skillById, type Skill } from '@/features/skills/skills';
import { unlockedSet } from '@/features/skills/store';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { fadeIn, riseIn } from '@/ui/Stagger';
import * as Haptics from 'expo-haptics';
import { useBottomPad, useTopPad } from '@/ui/StepChrome';
import { HINT_FAULTS, type MissReason, type RepFault, type RepRecord } from '@/engine/repCounter';
import type { Exercise } from '@/engine/types';
import type { SessionSummary } from '@/engine/session';
import type { HoldFault, HoldSummary } from '@/engine/holdTimer';
import { DIFFICULTY_COPY, FAULT_COPY, HOLD_COPY, faultCopy, formatDuration, missCopy } from '@/session/copy';
import { getLastSummary } from '@/session/lastSummary';
import { bestBefore, correctReps, deleteSession, getSession } from '@/storage/history';
import { SetCalories } from '@/features/energy/Calories';
import { useSettings } from '@/storage/settings';
import { Body, Button, Display, Label, LinkText, Mono, Rule, Stat, Strong } from '@/ui/primitives';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { Tally } from '@/ui/Tally';
import { TrueLine } from '@/ui/TrueLine';
import { color, space, type, font } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { EXERCISES, isTimed } from '@/engine/exercises';
import { formatMin } from '@/screentime/summary';
import { proofBlock } from '@/features/proof/proof';
import { deletePhoto } from '@/features/proof/photoStore';

/**
 * What the set turned into: "+30 min" large in the accent with a dot per minute, the bonuses and
 * caps in a line under it, and how the workout focus went. Reps become time here; it sits right
 * under the count so the two read as cause and effect.
 */
function EarnedNote({
  earned,
  focus,
}: {
  earned: { minutes: number; capped: boolean; next?: string | null; note?: string | null; noteOnly?: boolean } | null;
  focus?: { heldMin: number; continuesUntil: number | null } | null;
}) {
  const got = earned !== null && earned.minutes > 0;
  // Pluck once the screen is up, and give one success tap as the minutes land.
  const [pluck, setPluck] = useState(0);
  useEffect(() => {
    if (!got) return;
    const t = setTimeout(() => {
      setPluck(1);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }, 200);
    return () => clearTimeout(t);
  }, [got]);
  if (!earned && !focus) return null;
  const notes: string[] = [];
  // A note of its own (the backflip badge or daily limit, or a screen test that earns nothing) leads.
  if (earned?.note) notes.push(earned.note);
  if (earned && !earned.noteOnly)
    notes.push(
      got
        ? `Added to today's screen time.${earned.capped ? ' That reaches today’s earning limit.' : earned.next ? ` The next hour takes ${earned.next}.` : ''}`
        : earned.capped || !earned.next
          ? 'Today’s earning limit is reached: this set earned no screen time.'
          : `Next hour: ${earned.next} to go. This set’s work carries over until midnight.`,
    );
  if (focus?.continuesUntil)
    notes.push(`Focus continues until ${new Date(focus.continuesUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`);
  else if (focus && focus.heldMin > 0) notes.push(`Focus held ${focus.heldMin} min.`);
  if (!got && !notes.length) return null;
  const text = `${got ? `Plus ${earned!.minutes} minutes. ` : ''}${notes.join(' ')}`;
  return (
    <View style={{ gap: space.sm }} accessible accessibilityLabel={text}>
      {got && (
        <>
          {/* The moment reps become time: the line is plucked straight, the minutes arrive, one dot each. */}
          <TrueLine pluck={pluck} thickness={3} />
          <Animated.Text entering={riseIn(250)} style={styles.earnedBig} maxFontSizeMultiplier={1.2}>
            {`+${formatMin(earned!.minutes)}`}
          </Animated.Text>
          <View style={styles.minutes}>
            {Array.from({ length: Math.min(earned!.minutes, 60) }, (_, i) => (
              <Animated.View key={i} entering={fadeIn(450 + i * 22)} style={styles.minuteDot} />
            ))}
          </View>
        </>
      )}
      <Body tone="muted" size={type.note}>
        {notes.join(' ')}
      </Body>
    </View>
  );
}

/** "push-ups" → "Push-up"; "plank, side plank, crunches" → "Plank, side plank and crunch". */
function sentence(names: string[]): string {
  const one = names.map((n) => n.replace(/s$/, '').replace(/che$/, 'ch'));
  const text = one.length > 1 ? `${one.slice(0, -1).join(', ')} and ${one[one.length - 1]}` : one[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Skills this set unlocked: what they are, what they give, and the way to the tree. */
function NewSkills({ ids }: { ids: string[] }) {
  const skills = ids.map(skillById).filter((k): k is Skill => !!k);
  if (!skills.length) return null;
  const have = unlockedSet();
  const paths = [...new Set(skills.map((k) => k.path))].map((id) => PATHS.find((p) => p.id === id)!);
  const gives = paths
    .map((p) => {
      const boost = earnBoost(p.exercises[0], have) - 1;
      return p.boostPerSkill > 0 && boost > 0
        ? `${sentence(p.exercises.map((e) => EXERCISES[e].label.toLowerCase()))} sets now earn ${Math.round(boost * 100)}% more screen time.`
        : p.boostPerSkill > 0
          ? null
          : 'A badge for your collection.';
    })
    .filter(Boolean)
    .join(' ');
  const title = skills.length === 1 ? 'New skill' : `${skills.length} new skills`;
  return (
    <Glass style={{ gap: space.sm }}>
      <Label>{title}</Label>
      {skills.map((k) => (
        <Strong key={k.id} size={type.emphasis}>
          {k.title}
        </Strong>
      ))}
      {!!gives && (
        <Body tone="muted" size={type.note}>
          {gives}
        </Body>
      )}
      <Pressable accessibilityRole="link" onPress={() => router.push('/skills')} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
        <LinkText>See your skills</LinkText>
      </Pressable>
    </Glass>
  );
}

const END_NOTE: Record<SessionSummary['endReason'], string | null> = {
  user: null,
  target: 'Target reached.',
  idle: 'Ended on its own after a long stretch with no reps.',
  'paused-too-long': 'Ended on its own after a long pause.',
  'form-break': 'Ended at the first form break (test mode).',
};

/** A stored set that cannot be shown must not take the app down. */
export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

export default function SummaryScreen() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const guard = useTapGuard();
  const { id, fresh: freshParam } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const [settings, updateSettings] = useSettings();
  const guided = settings.experience !== 'quick';

  const data = useMemo(() => {
    const last = getLastSummary();
    // The in-memory copy is only for the set that just ended (opened from the session);
    // opened later from history, read what's saved (it may have been fixed since).
    if (id === 'last' || (last && last.savedId === id && freshParam === '1')) {
      return last
        ? {
            summary: last.summary,
            wallStart: last.wallStart,
            saved: last.savedId !== null,
            demo: !!last.demo,
            earned: last.earned ?? null,
            focus: last.focus ?? null,
            skills: last.skills ?? [],
            ghostNote: last.ghostNote ?? null,
            replay: (last.track?.frames.length ?? 0) > 0,
            savedId: last.savedId,
            fresh: true,
          }
        : null;
    }
    const stored = id ? getSession(id) : null;
    return stored
      ? {
          summary: stored.summary,
          wallStart: stored.row.startedAt,
          saved: true,
          demo: false,
          earned: null,
          focus: null,
          skills: [] as string[],
          ghostNote: null as string | null,
          replay: false,
          savedId: id,
          fresh: false,
        }
      : null;
  }, [id, freshParam]);
  // A count fixed by hand on this screen (history and calories follow it).
  const [fixed, setFixed] = useState<number | null>(null);

  if (!data) {
    return (
      <View style={[styles.empty, { paddingTop: topPad + space.md }]}>
        <Display size={type.headline}>Set not found</Display>
        <Body tone="muted">This set is no longer in your history.</Body>
        <Button label="Back home" onPress={() => router.dismissTo('/')} />
      </View>
    );
  }

  const { wallStart, saved, demo, earned, focus, savedId, fresh, skills, ghostNote, replay } = data;
  /** Another set of this exercise (not whatever was picked last), and a demo stays a demo. */
  const another = () => {
    const exercise = data.summary.exercise ?? 'pushup';
    updateSettings({ exercise });
    router.replace(demo ? { pathname: '/session', params: { demo: '1', ex: exercise } } : '/session');
  };
  const counted = fixed !== null || data.summary.counted !== undefined;
  // What the camera counted: kept from an earlier fix, or this set's own count when fixed just now.
  const cameraCount = data.summary.counted?.total ?? (fixed !== null ? data.summary.totalReps : null);
  const s =
    fixed === null
      ? data.summary
      : { ...data.summary, totalReps: fixed, cleanReps: Math.min(data.summary.counted?.clean ?? data.summary.cleanReps, fixed) };
  const faults = (Object.entries(s.faultCounts) as [RepFault, number][]).sort((a, b) => b[1] - a[1]);
  const misses = (Object.entries(s.missCounts) as [MissReason, number][]).sort((a, b) => b[1] - a[1]);
  const missTotal = misses.reduce((n, [, c]) => n + c, 0);
  const ex: Exercise = s.exercise ?? 'pushup';
  const crunch = ex === 'crunch';
  // Reps added by hand were never seen, so they're neither clean nor flagged.
  const added = Math.max(0, s.totalReps - (cameraCount ?? s.totalReps));
  const flagged = s.totalReps - s.cleanReps - added;
  const note = END_NOTE[s.endReason];
  const level = s.difficulty === 'easy' || s.difficulty === 'medium' || s.difficulty === 'hard' ? s.difficulty : null;
  const levelLabel = level ? `${DIFFICULTY_COPY[level].label} mode` : null;
  const header = `${new Date(wallStart).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${formatDuration(s.activeMs)}${levelLabel ? ` · ${levelLabel}` : ''}`;

  if (isTimed(s.exercise ?? 'pushup')) {
    return (
      <GlowScroll
        contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}
        header={
          <View style={styles.headRow}>
            <ExerciseGlyph exercise={s.exercise ?? 'plank'} size={36} />
            <Label style={{ flexShrink: 1 }}>{header}</Label>
          </View>
        }
      >
        <PlankResult
          hold={s.hold}
          sides={s.exercise === 'sidePlank' ? (s.holdSides ?? {}) : null}
          note={s.endReason === 'idle' ? 'Ended on its own after a long stretch out of position.' : note}
          saved={saved}
          demo={demo}
          guided={guided}
          easy={level === 'easy'}
          exercise={s.exercise ?? 'plank'}
          view={s.view ?? 'side'}
          best={
            saved && savedId && !demo ? <PersonalBest exercise={s.exercise ?? 'plank'} id={savedId} value={s.hold?.goodMs ?? 0} /> : null
          }
        />
        <GhostNote text={ghostNote} />
        {replay && <ReplayLink raced={ghostNote !== null} />}
        <ProofLink summary={s} id={savedId} saved={saved} demo={demo} />
        <EarnedNote earned={earned} focus={focus} />
        <NewSkills ids={skills} />
        <View style={{ gap: space.md }}>
          {fresh && <RestTimer />}
          <Button label={`Another ${EXERCISES[s.exercise ?? 'plank'].label.toLowerCase()}`} size="lg" onPress={guard(another)} />
          <Button label="Done" variant="ghost" onPress={() => router.dismissTo('/')} />
          {saved && savedId && !demo && <DeleteSet id={savedId} />}
        </View>
      </GlowScroll>
    );
  }

  return (
    <GlowScroll
      contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}
      header={
        <View style={styles.headRow}>
          <ExerciseGlyph exercise={ex} size={36} />
          <Label style={{ flexShrink: 1 }}>{header}</Label>
        </View>
      }
    >
      {s.totalReps === 0 ? (
        <View style={{ gap: space.md }}>
          <Display size={type.headline}>{`No ${EXERCISES[ex].unit} counted`}</Display>
          <Body tone="muted">{noRepsTip(ex, s.view ?? 'side', missTotal > 0)}</Body>
        </View>
      ) : (
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
            <Display size={type.hero * 1.8} fit style={{ fontFamily: font.displayBlack }}>
              {s.totalReps}
            </Display>
            <Body tone="muted" style={{ marginBottom: 18 }}>
              {EXERCISES[ex].unit}
            </Body>
          </View>
          {!counted && <Tally reps={s.reps.map((r) => r.clean)} height={30} maxGroups={20} />}
          <Mono tone="muted">{`${s.cleanReps} clean${flagged ? ` · ${flagged} flagged` : ''}${added ? ` · ${added} added by hand` : ''}`}</Mono>
          {counted && (
            <Mono tone="muted">{`Count fixed by hand${cameraCount !== null ? ` (the camera counted ${cameraCount})` : ''}.`}</Mono>
          )}
          {/* Same inputs as the history list (active time over reps), so a set shows one calorie figure everywhere. */}
          <SetCalories exercise={ex} activeMs={s.activeMs} holdMs={0} reps={s.totalReps} />
        </View>
      )}
      <EarnedNote earned={earned} focus={focus} />
      <NewSkills ids={skills} />
      {saved && savedId && !demo && s.totalReps > 0 && <PersonalBest exercise={ex} id={savedId} value={s.totalReps} />}
      {/* A count fixed by hand drops the ghost it made, so the race note no longer holds. */}
      {fixed === null && <GhostNote text={ghostNote} />}
      {replay && <ReplayLink raced={ghostNote !== null} />}
      <ProofLink summary={s} id={savedId} saved={saved} demo={demo} />
      {saved && savedId && !demo && (
        <FixCount
          total={s.totalReps}
          onFix={(n) => {
            const res = correctReps(savedId, n);
            if (res === 'deleted') {
              deletePhoto(savedId);
              router.dismissTo('/');
            } else if (res === 'saved') setFixed(n);
          }}
        />
      )}

      {note && <Mono tone="vial">{note}</Mono>}
      {demo ? (
        <Mono tone="muted">Demo set · not added to your history.</Mono>
      ) : (
        !saved && s.totalReps > 0 && <Mono tone="cue">This set could not be saved to history.</Mono>
      )}

      {guided && s.totalReps > 0 && level === 'easy' && (
        <View style={styles.tip}>
          <Label tone="vial">Next time</Label>
          <Body>
            {`Counted in Easy mode, without form checks. When setup feels easy, try Medium to get feedback on your ${crunch ? 'lift, feet and pace' : 'hips and depth'}.`}
          </Body>
        </View>
      )}
      {guided && s.totalReps > 0 && level !== 'easy' && (
        <NextTime faults={faults} misses={misses} cleanShare={s.cleanReps / s.totalReps} exercise={ex} />
      )}

      {/* The camera's detail for anyone who wants it: one tap, not the first thing after a set. */}
      {s.totalReps > 0 && (
        <Details label="Rep details">
          <View style={styles.stats}>
            <Stat size="lg" style={styles.stat} label="Clean" value={String(s.cleanReps)} tone="good" />
            <Stat size="lg" style={styles.stat} label="Flagged" value={String(flagged)} tone={flagged ? 'cue' : 'chalk'} />
            {!counted && <Stat size="lg" style={styles.stat} label="Best streak" value={String(s.bestCleanStreak)} />}
            {/* The camera's rep times no longer describe a count fixed by hand (like the streak and tempo). */}
            {!counted && (
              <Stat size="lg" style={styles.stat} label="Avg rep" value={s.avgRepMs ? `${(s.avgRepMs / 1000).toFixed(1)}s` : '—'} />
            )}
          </View>
          {!counted && s.reps.length > 1 && <TempoChart reps={s.reps} />}
          {faults.length > 0 && (
            <View style={{ gap: space.md }}>
              <Label>Form to work on</Label>
              <View style={styles.list}>
                {faults.map(([f, n], i) => (
                  <View key={f}>
                    {i > 0 && <Rule />}
                    <View style={styles.item}>
                      <Display size={type.displayM} tone={HINT_FAULTS.includes(f) ? 'muted' : 'cue'} style={{ minWidth: 40 }}>
                        {n}
                      </Display>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Strong>{faultCopy(f, ex)?.short ?? f}</Strong>
                        {guided && (
                          <Body tone="muted" size={type.note}>
                            {faultCopy(f, ex)?.detail}
                          </Body>
                        )}
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {misses.length > 0 && (
            <View style={{ gap: space.md }}>
              <Label>{`Not counted · ${missTotal}`}</Label>
              <View style={styles.list}>
                {misses.map(([m, n], i) => (
                  <View key={m}>
                    {i > 0 && <Rule />}
                    <View style={styles.item}>
                      <Display size={type.displayM} tone="muted" style={{ minWidth: 40 }}>
                        {n}
                      </Display>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Strong>{missCopy(m, ex)?.short ?? m}</Strong>
                        {guided && (
                          <Body tone="muted" size={type.note}>
                            {missCopy(m, ex)?.detail}
                          </Body>
                        )}
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
        </Details>
      )}
      {/* No reps: why, on its own (there is nothing to detail). */}
      {s.totalReps === 0 && misses.length > 0 && (
        <Mono tone="muted">{`${missTotal} ${missTotal === 1 ? 'rep was' : 'reps were'} seen but not counted.`}</Mono>
      )}

      <View style={{ gap: space.md }}>
        {fresh && <RestTimer />}
        <Button label="Another set" size="lg" onPress={guard(another)} />
        <Button label="Done" variant="ghost" onPress={() => router.dismissTo('/')} />
        {saved && savedId && !demo && <DeleteSet id={savedId} />}
      </View>
    </GlowScroll>
  );
}

/** Why nothing was counted, and what to change: by exercise and camera view. */
function noRepsTip(ex: Exercise, view: 'side' | 'front', seen: boolean): string {
  if (ex === 'crunch')
    return seen
      ? 'Crunches were seen but did not lift far enough. Curl up until your shoulder blades leave the floor, then lower back down.'
      : 'Make sure your whole body is in view, side-on to the phone, and that you start lying still on your back with your knees bent.';
  if (ex === 'backflip')
    return seen
      ? 'Flips were seen but not counted: land on both feet and stand up tall, without hands or knees touching down.'
      : 'Stand the phone 3–5 m away in portrait, side-on to you, with your whole body and room above your head in view, and start standing still.';
  if (ex === 'pullup')
    return seen
      ? 'Pulls were seen but not counted: get your chin over the bar from a still hang, without kicking the knees up.'
      : 'Stand the phone facing the bar, 2–2.5 m away, with your whole body and the bar in view, and start from a still hang.';
  if (seen)
    return 'Reps were seen but did not reach the full range. Go down until your elbows reach about 90° and push all the way back up.';
  return view === 'front'
    ? 'Make sure your head, shoulders and arms are in view, facing the phone, and that you start from a straight-arm plank.'
    : 'Make sure your whole body is in view, side-on to the phone, and that you start from a straight-arm plank.';
}

/** Plank results: time in good form first, then where the rest of the time went. */
function PlankResult({
  hold,
  sides,
  note,
  saved,
  demo,
  guided,
  easy,
  exercise,
  view,
  best,
}: {
  exercise: Exercise;
  view: 'side' | 'front';
  /** The personal-best card, right under the result as on rep sets. */
  best?: ReactNode;
  hold: HoldSummary | undefined;
  /** Side plank: each side's hold; null for a regular plank. */
  sides: SessionSummary['holdSides'] | null;
  note: string | null;
  saved: boolean;
  demo: boolean;
  guided: boolean;
  easy: boolean;
}) {
  if (!hold || hold.goodMs < 1000) {
    return (
      <View style={{ gap: space.md }}>
        <Display size={type.headline}>{sides ? 'No side plank timed' : 'No plank timed'}</Display>
        <Body tone="muted">
          {sides
            ? 'Hold a side plank facing the phone, with your whole body in view. The clock starts once you are steady.'
            : `Hold a plank on straight arms or forearms, ${view === 'front' ? 'facing' : 'side-on to'} the phone, with your body in view. The clock starts once you are steady.`}
        </Body>
        {demo && <Mono tone="muted">Demo set · not added to your history.</Mono>}
      </View>
    );
  }
  const faults = (Object.entries(hold.faultMs) as [HoldFault, number][]).filter(([, ms]) => ms >= 500).sort((a, b) => b[1] - a[1]);
  const pct = Math.round(hold.formPct * 100);
  const top = faults.find(([f]) => f !== 'dropped');
  const tip = top
    ? `Most of the lost time was "${HOLD_COPY[top[0]].short.toLowerCase()}". ${HOLD_COPY[top[0]].detail}`
    : hold.breaks === 0
      ? easy
        ? 'No breaks. When this feels easy, try Medium so the clock also checks your hips more closely.'
        : 'No breaks. Next time, pick a longer target.'
      : 'Rest a little longer between holds, then keep one straight line from shoulders to heels.';
  return (
    // Its own column: the screen staggers its children, and a fragment would arrive as one piece with no gaps.
    <View style={{ gap: space.xxl }}>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
          <Display size={type.hero * 1.5} fit style={{ fontFamily: font.displayBlack }}>
            {formatDuration(hold.goodMs)}
          </Display>
          <Body tone="muted" style={{ marginBottom: 16 }}>
            in good form
          </Body>
        </View>
        <View style={styles.formBar} accessible accessibilityLabel={`${pct} percent of the hold in good form`}>
          <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color.good }} />
        </View>
        <SetCalories exercise={exercise} activeMs={hold.totalMs} holdMs={hold.goodMs} reps={0} />
      </View>

      {best}
      {sides && <SideBalance sides={sides} />}

      {note && <Mono tone="vial">{note}</Mono>}
      {demo ? (
        <Mono tone="muted">Demo set · not added to your history.</Mono>
      ) : (
        !saved && <Mono tone="cue">This plank could not be saved to history.</Mono>
      )}

      {guided && (
        <View style={styles.tip}>
          <Label tone="vial">Next time</Label>
          <Body>{tip}</Body>
        </View>
      )}

      <Details label="Hold details">
        <View style={styles.stats}>
          <Stat size="lg" style={styles.stat} label="Good form" value={`${pct}%`} tone={pct >= 90 ? 'good' : pct >= 70 ? 'chalk' : 'cue'} />
          <Stat size="lg" style={styles.stat} label="Longest hold" value={formatDuration(hold.longestMs)} />
          <Stat size="lg" style={styles.stat} label="Breaks" value={String(hold.breaks)} tone={hold.breaks ? 'cue' : 'chalk'} />
          <Stat size="lg" style={styles.stat} label="Plank" value={hold.variant === 'forearm' ? 'Forearm' : 'High'} />
        </View>
        {(faults.length > 0 || hold.headDownMs >= 3000) && (
          <View style={{ gap: space.md }}>
            <Label>Time out of form</Label>
            <View style={styles.list}>
              {faults.map(([f, ms], i) => (
                <View key={f}>
                  {i > 0 && <Rule />}
                  <View style={styles.item}>
                    <Display size={type.displayM} tone="cue" style={{ minWidth: 64 }}>
                      {formatDuration(ms)}
                    </Display>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Strong>{HOLD_COPY[f].short}</Strong>
                      {guided && (
                        <Body tone="muted" size={type.note}>
                          {HOLD_COPY[f].detail}
                        </Body>
                      )}
                    </View>
                  </View>
                </View>
              ))}
              {hold.headDownMs >= 3000 && (
                <View>
                  {faults.length > 0 && <Rule />}
                  <View style={styles.item}>
                    <Display size={type.displayM} tone="muted" style={{ minWidth: 64 }}>
                      {formatDuration(hold.headDownMs)}
                    </Display>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Strong>{FAULT_COPY['head-dropping'].short}</Strong>
                      {guided && (
                        <Body tone="muted" size={type.note}>
                          {FAULT_COPY['head-dropping'].detail} This is a tip; it does not stop the clock.
                        </Body>
                      )}
                    </View>
                  </View>
                </View>
              )}
            </View>
          </View>
        )}
      </Details>
    </View>
  );
}

/** Closed by default: the numbers and charts behind the result, for anyone who wants them. */
function Details({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.lg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        hitSlop={8}
        style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}
      >
        <LinkText>{open ? `Hide ${label.toLowerCase()}` : `${label} ›`}</LinkText>
      </Pressable>
      {open && children}
    </View>
  );
}

/** Guided mode: one plain-language thing to focus on next set. */
function NextTime({
  faults,
  misses,
  cleanShare,
  exercise,
}: {
  faults: [RepFault, number][];
  misses: [MissReason, number][];
  cleanShare: number;
  exercise: Exercise;
}) {
  const topFault = faults.find(([f]) => !HINT_FAULTS.includes(f));
  const crunch = exercise === 'crunch';
  const flip = exercise === 'backflip';
  const tip = topFault
    ? `Most flagged reps were "${faultCopy(topFault[0], exercise).short.toLowerCase()}". ${faultCopy(topFault[0], exercise).detail}`
    : misses[0]
      ? `${missCopy(misses[0][0], exercise).detail} Those reps were not counted.`
      : cleanShare === 1
        ? flip
          ? 'Every landing was clean. Rest fully between flips, and stop while your landings are still this good.'
          : crunch
            ? 'Every crunch was clean. Next time, try a few more, or pause a moment at the top of each one.'
            : 'Every rep was clean. Next time, try a few more or slow the way down to about two seconds.'
        : flip
          ? 'Solid set. Jump up before you turn, tuck tight, and land with your knees soft.'
          : crunch
            ? 'Solid set. Curl up with your stomach, keep your feet down, and lower slowly.'
            : 'Solid set. Keep your body in one straight line from shoulders to heels.';
  return (
    <View style={styles.tip}>
      <Label tone="vial">Next time</Label>
      <Body>{tip}</Body>
    </View>
  );
}

/** A new best set, or the first set of an exercise: worth a moment. */
function PersonalBest({ exercise, id, value }: { exercise: Exercise; id: string; value: number }) {
  const [prev] = useState(() => bestBefore(exercise, id));
  if (value <= 0 || (prev !== null && value <= prev)) return null;
  const timed = isTimed(exercise);
  const text =
    prev === null
      ? `Your first ${EXERCISES[exercise].label.toLowerCase()} set is saved. This is the number to beat.`
      : `Up from ${timed ? formatDuration(prev) : prev}. That's a new best.`;
  return (
    <View style={styles.best} accessible accessibilityLabel={`${prev === null ? 'First set' : 'New personal best'}. ${text}`}>
      <Label tone="vial">{prev === null ? 'First set' : 'New personal best'}</Label>
      <Body size={type.detail}>{text}</Body>
    </View>
  );
}

/** How the set went against your ghost (the best set at its level). */
function GhostNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View style={styles.best} accessible accessibilityLabel={`Ghost race. ${text}`}>
      <Label tone="vial">Ghost race</Label>
      <Body size={type.detail}>{text}</Body>
    </View>
  );
}

/** The just-finished set, replayed as stick figures (against the ghost it raced, if any). */
function ReplayLink({ raced }: { raced: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Plays this set back as a stick figure"
      hitSlop={8}
      onPress={() => router.push('/replay')}
      style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}
    >
      <LinkText>{raced ? 'Watch the race ›' : 'Watch replay ›'}</LinkText>
    </Pressable>
  );
}

/** The way to the set's proof card, only for a set that can be one. */
function ProofLink({ summary, id, saved, demo }: { summary: SessionSummary; id: string | null; saved: boolean; demo: boolean }) {
  if (!id || !proofBlock(summary, { saved, demo }).ok) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens an image of this set you can share"
      hitSlop={8}
      onPress={() => router.push({ pathname: '/proof/[id]', params: { id } })}
      style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}
    >
      <LinkText>Share proof card ›</LinkText>
    </Pressable>
  );
}

/**
 * "Count wrong? Fix it": the camera can miss or add a rep. The fix goes into
 * history and calories, never into screen time already earned.
 */
function FixCount({ total, onFix }: { total: number; onFix: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(total);
  if (!open) {
    return (
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => (setN(total), setOpen(true))} style={{ alignSelf: 'flex-start' }}>
        <LinkText>Count wrong? Fix it ›</LinkText>
      </Pressable>
    );
  }
  return (
    <View style={styles.fix}>
      <Label>Reps you did</Label>
      <View style={styles.fixRow}>
        <Step label="−" a11y="One fewer rep" disabled={n <= 0} onPress={() => setN((v) => Math.max(0, v - 1))} />
        <Display size={type.pageHero} accessibilityLiveRegion="polite">
          {n}
        </Display>
        <Step label="+" a11y="One more rep" disabled={n >= 500} onPress={() => setN((v) => Math.min(500, v + 1))} />
      </View>
      <Body tone="muted" size={type.caption}>
        {n === 0
          ? 'Saving 0 deletes this set from your history.'
          : 'Fixing the count updates your history, best set and calories. Screen time already earned stays the same.'}
      </Body>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button
          label="Save"
          style={{ flex: 1 }}
          disabled={n === total}
          onPress={() => {
            const save = () => {
              onFix(n);
              setOpen(false);
            };
            // 0 deletes the set: ask, the same as Delete this set does.
            if (n > 0) save();
            else
              Alert.alert('Delete this set?', 'A count of 0 removes the set from your history. It can’t be undone.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: save },
              ]);
          }}
        />
        <Button label="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}

/**
 * A rest countdown after a fresh set: 60–90 s is plenty; going sooner is fine.
 * Counted from a deadline, so a phone that locks during the rest still shows
 * the right time when it wakes.
 */
function RestTimer({ seconds = 75 }: { seconds?: number }) {
  const [deadline] = useState(() => Date.now() + seconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  useEffect(() => {
    if (left <= 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [left, now]);
  return (
    <Mono tone={left > 0 ? 'muted' : 'good'} accessibilityLiveRegion={left === 0 ? 'polite' : 'none'}>
      {left > 0 ? `Rest ${formatDuration(left * 1000)} before the next set, or go when ready` : 'Rested. Ready for the next set.'}
    </Mono>
  );
}

/** Delete a saved set from history (asks first: it can't be undone). */
function DeleteSet({ id }: { id: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={12}
      style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}
      onPress={() =>
        Alert.alert(
          'Delete this set?',
          'It comes off your history, totals and best sets. Screen time it earned stays. This can’t be undone.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () => {
                deleteSession(id);
                deletePhoto(id);
                router.dismissTo('/');
              },
            },
          ],
        )
      }
    >
      <Label tone="fault">Delete this set</Label>
    </Pressable>
  );
}

/** One bar per rep: height = time taken, colour = clean or flagged. */
function TempoChart({ reps }: { reps: RepRecord[] }) {
  const max = Math.max(...reps.map((r) => r.durationMs));
  return (
    <View style={{ gap: space.sm }}>
      <Label>Each rep · bar height is time taken</Label>
      <View
        style={styles.chart}
        accessible
        accessibilityLabel={`Rep tempo chart: ${reps.length} reps, ${reps.filter((r) => !r.clean).length} flagged`}
      >
        {reps.map((r) => (
          <View key={r.index} style={styles.barSlot}>
            <View
              style={[
                styles.bar,
                { height: `${Math.max(6, (r.durationMs / max) * 100)}%`, backgroundColor: r.clean ? color.chalk2 : color.cue },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Mono size={type.micro} tone="muted">
          rep 1
        </Mono>
        <Mono size={type.micro} tone="muted">{`${(max / 1000).toFixed(1)}s max`}</Mono>
        <Mono size={type.micro} tone="muted">{`rep ${reps.length}`}</Mono>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  best: { gap: space.xs },
  fix: {
    gap: space.sm,
    paddingVertical: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
  },
  fixRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  earnedBig: { fontFamily: font.wide, fontSize: 56, lineHeight: 62, color: color.vialText },
  minutes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: 360 },
  minuteDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.vial },
  page: { paddingHorizontal: space.xl, gap: space.xxl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  empty: { flex: 1, backgroundColor: color.ground, padding: space.xl, gap: space.lg },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg },
  stat: { flex: 0, width: '50%' },
  list: { borderRadius: 26, borderWidth: 1, borderColor: color.glassLine, backgroundColor: color.glass, overflow: 'hidden' },
  item: { flexDirection: 'row', gap: space.lg, padding: space.lg, alignItems: 'flex-start' },
  // A note, not a card: a rule above and the words.
  tip: {
    gap: space.sm,
    paddingTop: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 96, gap: 3 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  formBar: { height: 8, borderRadius: 4, backgroundColor: color.raised, overflow: 'hidden' },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 2 },
});

/**
 * Side plank: each side, and whether they match. The McGill side-bridge test
 * treats left and right within about 5% of each other as balanced.
 */
function SideBalance({ sides }: { sides: NonNullable<SessionSummary['holdSides']> }) {
  const l = sides.left?.goodMs ?? 0;
  const r = sides.right?.goodMs ?? 0;
  const both = l > 0 && r > 0;
  const gap = both ? Math.abs(l - r) / Math.max(l, r) : 0;
  const weaker = l < r ? 'left' : 'right';
  const verdict = !both
    ? `Only the ${l > 0 ? 'left' : 'right'} side was timed. Do the other side next time to compare.`
    : gap <= 0.05
      ? 'Balanced: both sides within 5% of each other.'
      : `Your ${weaker} side held ${Math.round(gap * 100)}% less. Give it a little extra work.`;
  return (
    <View style={{ gap: space.md }}>
      <Label>Each side</Label>
      <View style={{ flexDirection: 'row', gap: space.lg }}>
        {(['left', 'right'] as const).map((s) => (
          <View key={s} style={{ flex: 1, gap: 4 }}>
            <Label>{s === 'left' ? 'Left side' : 'Right side'}</Label>
            <Display size={type.headline}>{sides[s] ? formatDuration(sides[s]!.goodMs) : '–'}</Display>
            {sides[s] && <Mono size={type.small} tone="muted">{`${Math.round(sides[s]!.formPct * 100)}% good form`}</Mono>}
          </View>
        ))}
      </View>
      <Body tone={both && gap > 0.05 ? 'chalk' : 'muted'}>{verdict}</Body>
    </View>
  );
}
