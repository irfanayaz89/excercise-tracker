import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, StyleSheet, TextInput, View } from 'react-native';
import { GlowScroll } from '@/features/today/Surfaces';
import {
  appCapProblem,
  CATEGORY_PRESETS,
  emptyCategory,
  linkCategories,
  MAX_CATEGORIES,
  newCategoryId,
  overlapNotes,
  overlapsOf,
  usesOf,
} from '@/screentime/categories';
import { changeRules, countLabel, describeChange, editBase, pickApps, selectionProblem } from '@/screentime/edit';
import { MAX_APPS } from '@/screentime/rules';
import type { AppCategory, RulesCore } from '@/screentime/types';
import { Body, Button, Chip, Display, Strong } from '@/ui/primitives';
import { Section, ToggleRow } from '@/ui/rows';
import { BackPill, TAB_BAR_ROOM, TOP_GAP } from '@/ui/StepChrome';
import { Atmosphere } from '@/ui/palette';
import { still as color, font, space, type } from '@/ui/theme';
import { useTapGuard } from '@/ui/useTapGuard';
import { haptic } from '@/ui/haptics';

/**
 * Make or edit one of your own categories: a name, its apps (and categories and sites), and
 * whether it's always blocked. Limits and lock times can then use it, and follow its edits.
 * Changes follow the strictness rules: taking apps out of a category that blocks them waits.
 */
function CategoryEditorBody() {
  const guard = useTapGuard();
  const { id, name: preset } = useLocalSearchParams<{ id: string; name?: string }>();
  const base = editBase();
  const existing = base.categories.find((c) => c.id === id) ?? null;
  const isNew = !existing;
  const [cat, setCat] = useState<AppCategory>(() => existing ?? emptyCategory(newCategoryId(base), preset ?? ''));
  const [blocked, setBlocked] = useState(() => base.blockedCats.includes(cat.id));
  const [message, setMessage] = useState<string | null>(null);
  const set = (patch: Partial<AppCategory>) => setCat((c) => ({ ...c, ...patch }));

  // What the rules would be with this edit, linked: used for the overlap note and the 50-app check.
  const next = (): RulesCore => {
    const b = editBase();
    const named = { ...cat, name: cat.name.trim() || 'Category' };
    const categories = isNew ? [...b.categories, named] : b.categories.map((c) => (c.id === cat.id ? named : c));
    const blockedCats = blocked ? [...new Set([...b.blockedCats, cat.id])] : b.blockedCats.filter((x) => x !== cat.id);
    return linkCategories({ ...b, categories, blockedCats });
  };
  const preview = next();
  const overlaps = overlapsOf(preview, cat);
  const sharing = overlapNotes(Platform.OS, overlaps, preview.categories.length - 1);
  const uses = usesOf(preview, cat.id);
  const empty = countLabel(cat.apps) === 'None picked';
  const taken = new Set(base.categories.filter((c) => c.id !== cat.id).map((c) => c.name.toLowerCase()));

  const commit = (rules: RulesCore) => {
    const res = changeRules(rules);
    if (res.result === 'applied') router.back();
    else setMessage(describeChange(res));
  };

  const save = () => {
    if (isNew && editBase().categories.length >= MAX_CATEGORIES) return setMessage(`Up to ${MAX_CATEGORIES} categories.`);
    const rules = next();
    const cap = appCapProblem(rules, MAX_APPS, Platform.OS);
    if (cap) return setMessage(cap);
    commit(rules);
  };

  return (
    <GlowScroll
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.page, { paddingTop: TOP_GAP, paddingBottom: TAB_BAR_ROOM }]}
      keyboardShouldPersistTaps="handled"

      header={
        <View style={styles.header}>
          <Display size={type.displayM}>{isNew ? 'New category' : cat.name || 'Category'}</Display>
          <BackPill label="Cancel" onPress={() => router.back()} />
        </View>
      }
    >
      <Section title="Name">
        <TextInput
          value={cat.name}
          onChangeText={(name) => set({ name: name.slice(0, 30) })}
          placeholder="Social, Chat, Work…"
          placeholderTextColor={color.faint}
          style={styles.input}
          accessibilityLabel="Name"
        />
        {isNew && (
          <View style={[styles.chips, { paddingBottom: space.lg }]}>
            {CATEGORY_PRESETS.filter((p) => !taken.has(p.toLowerCase())).map((p) => (
              <Chip key={p} label={p} selected={cat.name === p} onPress={() => set({ name: p })} />
            ))}
          </View>
        )}
      </Section>

      <Section title="Apps">
        <View style={styles.pad}>
          <Body tone="muted" size={type.caption}>
            {empty
              ? Platform.OS === 'ios'
                ? 'Single apps, whole categories (like Social) and websites. Whole categories keep you clear of iPhone’s 50-app limit.'
                : 'Pick the apps that belong together.'
              : countLabel(cat.apps)}
          </Body>
          <Button
            size="sm"
            variant="ghost"
            label={empty ? 'Pick apps' : 'Change apps'}
            onPress={guard(async () => {
              const picked = await pickApps(cat.name || 'Category', cat.apps);
              if (!picked) return;
              const bad = selectionProblem(picked);
              if (bad) setMessage(bad);
              else {
                setMessage(null);
                set({ apps: picked });
              }
            })}
          />
          {Platform.OS === 'ios' && !empty && (
            <Body tone="muted" size={type.caption}>
              If iPhone ever stops blocking these apps after an update, tap Change apps and pick them again.
            </Body>
          )}
        </View>
      </Section>

      <Section title="Always blocked">
        <ToggleRow
          label="Block these apps"
          hint="Adds this category to your blocked apps: blocked during lock times and once the daily limit is used up. Turning it off counts as making things easier."
          value={blocked}
          onChange={setBlocked}
        />
      </Section>

      {(uses.length > 0 || sharing.lines.length > 0 || sharing.rule) && (
        <View style={styles.note}>
          {uses.length > 0 && (
            <Body size={type.note}>
              <Strong size={type.note}>Used by: </Strong>
              {uses.join(', ')}
            </Body>
          )}
          {sharing.lines.map((line, i) => (
            <Body key={overlaps[i].id} size={type.note}>
              {line}
            </Body>
          ))}
          {sharing.rule && (
            <Body tone="muted" size={type.caption}>
              {sharing.rule}
            </Body>
          )}
        </View>
      )}

      {message && (
        <View style={styles.note} accessibilityLiveRegion="polite">
          <Body size={type.note}>{message}</Body>
        </View>
      )}

      <View style={{ gap: space.md }}>
        <Button label={isNew ? 'Add category' : 'Save'} disabled={empty || !cat.name.trim()} onPress={save} />
        {!isNew && (
          <Button
            variant="danger"
            label="Delete"
            onPress={() =>
              Alert.alert(
                'Delete this category?',
                'Limits and lock times that use it keep its apps. If it’s always blocked, its apps leave your blocked list, which counts as making things easier.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                      haptic.warning();
                      const b = editBase();
                      commit({ ...b, categories: b.categories.filter((c) => c.id !== cat.id) });
                    },
                  },
                ],
              )
            }
          />
        )}
      </View>
    </GlowScroll>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: space.xs,
    alignItems: 'center',
    gap: space.md,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pad: { paddingVertical: space.lg, gap: space.md },
  input: { paddingVertical: space.lg, color: color.chalk, fontFamily: font.body, fontSize: 17 },
  note: { gap: space.sm, padding: space.lg, borderRadius: 22, backgroundColor: color.glass, borderWidth: 1, borderColor: color.glassLine },
});

/** Screen time lives in the Still atmosphere: a night ground and quiet type, whatever the phone's theme. */
export default function CategoryEditor() {
  return (
    <Atmosphere palette={color}>
      <CategoryEditorBody />
    </Atmosphere>
  );
}
