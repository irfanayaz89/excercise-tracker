import { router, useLocalSearchParams } from 'expo-router';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ScreenTime, type InstalledApp } from '../../modules/screen-time/src';
import { finishPick } from '@/screentime/edit';
import { EMPTY_SELECTION } from '@/screentime/rules';
import type { Selection } from '@/screentime/types';
import { Glow } from '@/features/today/Surfaces';
import { Body, Button, Display, Mono, Strong } from '@/ui/primitives';
import { still as color, font, radius, space, type } from '@/ui/theme';
import { Atmosphere } from '@/ui/palette';
import { haptic } from '@/ui/haptics';

/**
 * Android's app picker (iPhone uses Apple's own). Lists launchable apps with their categories. It's a
 * top-level screen, so it opens over whatever asked for it (Screen Time setup or the Focus tab) and
 * Done or Cancel goes straight back there.
 */
function AppPickerBody() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const { title, current } = useLocalSearchParams<{ title?: string; current?: string }>();
  const start = useMemo<Selection>(() => {
    try {
      return current ? { ...EMPTY_SELECTION, ...(JSON.parse(current) as Selection) } : EMPTY_SELECTION;
    } catch {
      return EMPTY_SELECTION;
    }
  }, [current]);
  const [apps, setApps] = useState<InstalledApp[] | null>(null);
  const [picked, setPicked] = useState(() => new Set(start.apps));
  const [cats, setCats] = useState(() => new Set(start.categories));
  const [q, setQ] = useState('');

  useEffect(() => {
    let live = true;
    void (ScreenTime?.installedApps?.() ?? Promise.resolve([])).then((a) => live && setApps(a)).catch(() => live && setApps([]));
    return () => {
      live = false;
      // Leaving any other way counts as cancel.
      finishPick(null);
    };
  }, []);

  const categories = useMemo(() => [...new Set((apps ?? []).map((a) => a.category).filter(Boolean))].sort(), [apps]);
  const shown = (apps ?? []).filter((a) => !q || a.label.toLowerCase().includes(q.toLowerCase()));
  const toggle = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };

  return (
    // The keyboard pushes Done up with it instead of covering it (Android draws edge to edge).
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: color.ground, paddingTop: topPad }}>
      <Glow />
      <View style={[styles.pad, { gap: space.md }]}>
        <View style={styles.header}>
          <Display size={type.displayM}>{title ?? 'Pick apps'}</Display>
          <BackPill label="Cancel" onPress={() => router.back()} />
        </View>
        {categories.length > 0 && (
          <View style={styles.chips}>
            {categories.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: cats.has(c) }}
                onPress={() => {
                  haptic.select();
                  setCats((s) => toggle(s, c));
                }}
                style={[styles.chip, cats.has(c) && styles.chipOn]}
              >
                <Mono size={type.small} tone={cats.has(c) ? 'ink' : 'chalk'}>
                  {`All ${c}`}
                </Mono>
              </Pressable>
            ))}
          </View>
        )}
        <Body tone="muted" size={type.caption}>
          {categories.length > 0
            ? 'A category covers the apps that list themselves in it, including ones you install later. Apps with no category need picking one by one. '
            : ''}
          Cloned apps (Dual apps), work profile and Private Space apps can’t be blocked.
        </Body>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search apps"
          placeholderTextColor={color.faint}
          style={styles.search}
          accessibilityLabel="Search apps"
        />
      </View>
      {apps === null ? (
        <ActivityIndicator color={color.vial} style={{ marginTop: space.xxl }} />
      ) : (
        <FlatList
          data={shown}
          // While searching, the first tap on an app picks it (not just closes the keyboard).
          keyboardShouldPersistTaps="handled"
          keyExtractor={(a) => a.packageName}
          contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.huge }}
          ListEmptyComponent={<Body tone="muted">No apps found.</Body>}
          renderItem={({ item }) => {
            const viaCat = cats.has(item.category);
            const on = picked.has(item.packageName) || viaCat;
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: viaCat }}
                disabled={viaCat}
                onPress={() => {
                  haptic.select();
                  setPicked((s) => toggle(s, item.packageName));
                }}
                style={styles.row}
              >
                <View style={[styles.box, on && styles.boxOn]} />
                <View style={{ flex: 1 }}>
                  <Strong size={type.detail}>{item.label}</Strong>
                  <Mono size={type.micro} tone="muted">
                    {viaCat ? `in ${item.category}` : item.category || item.packageName}
                  </Mono>
                </View>
              </Pressable>
            );
          }}
        />
      )}
      <View style={[styles.pad, { paddingBottom: bottomPad }]}>
        <Button
          label={`Done · ${picked.size} app${picked.size === 1 ? '' : 's'}${cats.size ? `, ${cats.size} categor${cats.size === 1 ? 'y' : 'ies'}` : ''}`}
          onPress={() => {
            finishPick({ apps: [...picked].sort(), categories: [...cats].sort(), domains: [] });
            router.back();
          }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.xl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: space.xs,
    alignItems: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingHorizontal: space.md,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.line,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: color.vial, borderColor: color.vial },
  search: {
    height: 44,
    borderRadius: 22,
    backgroundColor: color.glass,
    paddingHorizontal: space.md,
    color: color.chalk,
    fontFamily: font.body,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: color.line },
  boxOn: { backgroundColor: color.vial, borderColor: color.vial },
});

/** Screen time lives in the Still atmosphere: a night ground and quiet type, whatever the phone's theme. */
export default function AppPicker() {
  return (
    <Atmosphere palette={color}>
      <AppPickerBody />
    </Atmosphere>
  );
}
