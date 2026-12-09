import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EXERCISES } from '@/engine/exercises';
import type { Exercise } from '@/engine/types';
import { earnBoost, MAX_BOOST, nextSkill, visiblePaths, type Skill, type SkillPath } from '@/features/skills/skills';
import { unlockedSet, useSkills, type Unlock } from '@/features/skills/store';
import { Glass, GlowScroll } from '@/features/today/Surfaces';
import { dayMonth } from '@/fitness/format';
import { useSettings } from '@/storage/settings';
import { usePalette } from '@/ui/palette';
import { Body, Display, Label, Strong } from '@/ui/primitives';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { font, space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * The skill tree: each path a line of milestones the camera checks, unlocked in any order. Done
 * ones are filled and dated, the next one is ringed and says how to get it.
 */
export default function SkillsScreen() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const guard = useTapGuard();
  const [settings] = useSettings();
  const state = useSkills();
  const unlocked = unlockedSet(state);
  const paths = visiblePaths(unlocked, settings.backflip.enabled);
  const total = paths.reduce((n, p) => n + p.skills.length, 0);
  const done = paths.reduce((n, p) => n + p.skills.filter((k) => unlocked.has(k.id)).length, 0);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/train'));

  return (
    <GlowScroll
      contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}
      header={
        <View style={styles.header}>
          <BackPill label="‹ Back" onPress={close} />
        </View>
      }
    >
      <View style={{ gap: space.sm }}>
        <Display size={type.headline} accessibilityRole="header">
          Skills
        </Display>
        <Body tone="muted">
          {`${done} of ${total} unlocked. Each skill makes its path earn ${pct(paths[0]?.boostPerSkill ?? 0.05)} more screen time per rep, up to ${pct(MAX_BOOST)}. The camera checks every one, so they come from sets on Medium or Hard with straight legs. Counts fixed by hand don’t count.`}
        </Body>
      </View>

      {paths.map((p) => (
        <PathCard
          key={p.id}
          path={p}
          unlocked={state.unlocked}
          have={unlocked}
          onTrain={guard((exercise: Exercise) => router.push({ pathname: '/exercise/[id]', params: { id: exercise } }))}
        />
      ))}
    </GlowScroll>
  );
}

function PathCard({
  path,
  unlocked,
  have,
  onTrain,
}: {
  path: SkillPath;
  unlocked: Record<string, Unlock>;
  have: Set<string>;
  onTrain: (exercise: Exercise) => void;
}) {
  const c = usePalette();
  const next = nextSkill(path, have);
  const count = path.skills.filter((k) => have.has(k.id)).length;
  const boost = earnBoost(path.exercises[0], have) - 1;
  const reward = path.boostPerSkill > 0 ? (boost > 0 ? `+${pct(boost)} screen time` : 'No boost yet') : 'Badges only, no extra screen time';
  const names = path.exercises.map((e) => EXERCISES[e].label.toLowerCase()).join(', ');

  return (
    <Glass style={{ gap: space.lg }}>
      <View style={styles.pathTop} accessible accessibilityLabel={`${path.title} path: ${count} of ${path.skills.length}. ${reward}.`}>
        <View style={{ flex: 1, gap: 2 }}>
          <Strong size={type.title}>{path.title}</Strong>
          <Body tone="muted" size={type.caption}>
            {names.charAt(0).toUpperCase() + names.slice(1)}
          </Body>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={[styles.count, { color: c.chalk }]} maxFontSizeMultiplier={1.3}>
            {`${count}/${path.skills.length}`}
          </Text>
          <Text style={[styles.reward, { color: boost > 0 ? c.vialText : c.muted }]} maxFontSizeMultiplier={1.3}>
            {reward}
          </Text>
        </View>
      </View>

      <View>
        {path.skills.map((k, i) => (
          <SkillRow
            key={k.id}
            skill={k}
            unlock={unlocked[k.id]}
            next={next?.id === k.id}
            last={i === path.skills.length - 1}
            onTrain={onTrain}
          />
        ))}
      </View>
    </Glass>
  );
}

function SkillRow({
  skill,
  unlock,
  next,
  last,
  onTrain,
}: {
  skill: Skill;
  unlock: Unlock | undefined;
  next: boolean;
  last: boolean;
  onTrain: (exercise: Exercise) => void;
}) {
  const c = usePalette();
  const done = !!unlock;
  const state = done ? `Unlocked ${dayMonth(unlock.at)}` : next ? 'Next' : 'Locked';
  return (
    <View style={styles.row} accessible accessibilityLabel={`${skill.title}. ${skill.detail} ${state}.`}>
      {/* The path's line: a node per skill, joined to the next one. */}
      <View style={styles.rail}>
        <View
          style={[
            styles.node,
            done
              ? { backgroundColor: c.vial, borderColor: c.vial }
              : next
                ? { borderColor: c.vialText, borderWidth: 2 }
                : { borderColor: c.glassLine },
          ]}
        >
          {done && (
            <Text style={[styles.tick, { color: c.vialInk }]} maxFontSizeMultiplier={1}>
              ✓
            </Text>
          )}
        </View>
        {!last && <View style={[styles.link, { backgroundColor: done ? c.vial : c.glassLine }]} />}
      </View>
      <View style={[styles.text, !last && { paddingBottom: space.lg }]}>
        <Strong tone={done || next ? 'chalk' : 'muted'}>{skill.title}</Strong>
        <Body tone="muted" size={type.note}>
          {skill.detail}
        </Body>
        {done ? (
          <Label tone="muted">{state}</Label>
        ) : next ? (
          <Pressable accessibilityRole="button" onPress={() => onTrain(skill.exercise)} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
            <Text style={[styles.go, { color: c.vialText }]} maxFontSizeMultiplier={1.4}>
              Go for it
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const NODE = 26;

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  pathTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  count: { fontFamily: font.wide, fontSize: type.displayS },
  reward: { fontFamily: font.bodySemi, fontSize: type.caption },
  row: { flexDirection: 'row', gap: space.md },
  rail: { width: NODE, alignItems: 'center' },
  node: { width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, fontWeight: '700' },
  link: { width: 2, flex: 1, marginVertical: 2 },
  text: { flex: 1, gap: 2, paddingTop: 2 },
  go: { fontFamily: font.bodySemi, fontSize: type.note, paddingTop: space.xs },
});
