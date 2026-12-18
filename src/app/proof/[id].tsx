import { ImageFormat, makeImageFromView } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { EXERCISES, isTimed } from '@/engine/exercises';
import type { SessionSummary } from '@/engine/session';
import { keyFrame, levelOf, type GhostTrack } from '@/features/ghost/ghost';
import { getGhost } from '@/features/ghost/store';
import { proofBlock, proofOf, type ProofFact } from '@/features/proof/proof';
import { ProofPhoto } from '@/features/proof/ProofPhoto';
import { getPhoto, type ProofPhoto as Photo } from '@/features/proof/photoStore';
import { ToggleRow, Section } from '@/ui/rows';
import { GlowScroll } from '@/features/today/Surfaces';
import { formatDuration } from '@/session/copy';
import { getLastSummary } from '@/session/lastSummary';
import { getSession } from '@/storage/history';
import { ExerciseGlyph } from '@/ui/Diagrams';
import { GhostFigure, boundsOf } from '@/ui/GhostFigure';
import { Atmosphere, usePalette } from '@/ui/palette';
import { Body, Button, Chip, Display, Label, Mono } from '@/ui/primitives';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { Tally } from '@/ui/Tally';
import { color, font, move, radius, space, type } from '@/ui/theme';

/** A stored set that cannot be shown must not take the app down. */
export { ErrorScreen as ErrorBoundary } from '@/ui/ErrorScreen';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * Proof card: one set as an image to share. It shows the count, the rep tally, a stick figure drawn
 * from the body points the camera saw (never the camera picture), and only the checks that really
 * ran on this set, caveats included.
 */
export default function ProofScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const topPad = useTopPad();
  const bottomPad = useBottomPad();
  const { width } = useWindowDimensions();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The stick figure unless you pick the photo; the face blurred unless you turn that off.
  const [usePhoto, setUsePhoto] = useState(false);
  const [blurFace, setBlurFace] = useState(true);

  const data = useMemo(() => {
    const stored = id ? getSession(id) : null;
    if (!stored) return null;
    const summary = stored.summary;
    // The figure: the set that just ended keeps its body points in memory; an older set has them
    // only if it is the ghost for its level.
    const last = getLastSummary();
    let track: GhostTrack | null = last?.savedId === id ? (last.track ?? null) : null;
    const level = levelOf(summary);
    if (!track && level) {
      const g = getGhost(summary.exercise ?? 'pushup', level);
      if (g?.sessionId === id) track = g;
    }
    return { summary, wallStart: stored.row.startedAt, track, photo: getPhoto(id) };
  }, [id]);

  const header = (
    <View style={styles.header}>
      <Label tone="vial">Proof card</Label>
      <BackPill label="Close" onPress={back} />
    </View>
  );

  if (!data) {
    return (
      <GlowScroll contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]} header={header}>
        <Display size={type.headline}>Set not found</Display>
        <Body tone="muted">This set is no longer in your history, so there is nothing to share.</Body>
        <Button label="Back" onPress={back} />
      </GlowScroll>
    );
  }

  const block = proofBlock(data.summary, { saved: true, demo: false });
  const cardW = Math.min(width - space.xl * 2, 400);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setError('Sharing isn’t available on this phone.');
        return;
      }
      // Skia's types predate React Native's element refs; it takes the native view either way.
      const image = await makeImageFromView(cardRef as unknown as RefObject<number | null>);
      if (!image) throw new Error('no image');
      const file = new File(Paths.cache, `trueline-set-${id}.png`);
      if (file.exists) file.delete();
      file.write(image.encodeToBase64(ImageFormat.PNG, 100), { encoding: 'base64' });
      await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share your set' });
    } catch {
      setError('The image couldn’t be made. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlowScroll contentContainerStyle={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]} header={header}>
      {block.ok ? (
        <>
          {/* Always the workout's dark colours, so a shared card looks the same from every phone. */}
          <Atmosphere palette={move}>
            <View ref={cardRef} collapsable={false} style={[styles.cardWrap, { width: cardW }]}>
              <ProofCard
                summary={data.summary}
                wallStart={data.wallStart}
                track={data.track}
                width={cardW}
                photo={usePhoto ? data.photo : null}
                blurFace={blurFace}
              />
            </View>
          </Atmosphere>
          {data.photo && (
            <View style={{ gap: space.md }}>
              <View style={styles.choice} accessibilityRole="radiogroup" accessibilityLabel="On the card">
                <Chip label="Stick figure" selected={!usePhoto} onPress={() => setUsePhoto(false)} />
                <Chip label="Photo" selected={usePhoto} onPress={() => setUsePhoto(true)} />
              </View>
              {usePhoto && (
                <Section>
                  <ToggleRow
                    label="Blur my face"
                    hint="The face in the photo is blurred on the card. If it can't be found, the whole photo is blurred."
                    value={blurFace}
                    onChange={setBlurFace}
                  />
                </Section>
              )}
            </View>
          )}
          <Body tone="muted" size={type.note}>
            {usePhoto && data.photo
              ? `This card includes the photo from your set${blurFace ? ', with your face blurred' : ''}. It's only sent if you share it, and the photo is deleted from this phone a day after the set.`
              : 'Only the numbers and a figure drawn from your body points are shared. No video of you is ever saved or sent.'}
          </Body>
          <View style={{ gap: space.md }}>
            {error && (
              <Body tone="cue" size={type.note} accessibilityLiveRegion="polite">
                {error}
              </Body>
            )}
            <Button label={busy ? 'Making the image…' : 'Share image'} size="lg" disabled={busy} onPress={() => void share()} />
            <Button label="Done" variant="ghost" onPress={back} />
          </View>
        </>
      ) : (
        <>
          <Display size={type.headline}>Can’t share this set</Display>
          <Body tone="muted">{block.reason}</Body>
          <Button label="Back" onPress={back} />
        </>
      )}
    </GlowScroll>
  );
}

function ProofCard({
  summary: s,
  wallStart,
  track,
  width,
  photo,
  blurFace,
}: {
  summary: SessionSummary;
  wallStart: number;
  track: GhostTrack | null;
  width: number;
  /** Show the set's photo instead of the stick figure. */
  photo: Photo | null;
  blurFace: boolean;
}) {
  const c = usePalette();
  const ex = s.exercise ?? 'pushup';
  const timed = isTimed(ex);
  const proof = proofOf(s, Platform.OS);
  const frame = track ? keyFrame(track, s.avgRepMs) : null;
  const bounds = frame ? boundsOf([frame], track!.aspect) : null;
  // A photo gets a taller frame than a stick figure: it's the point of the card then.
  const figH = Math.round(width * (photo ? 0.62 : 0.36));
  const date = new Date(wallStart).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const level = s.difficulty === 'medium' ? 'Medium' : s.difficulty === 'hard' ? 'Hard' : s.difficulty === 'easy' ? 'Easy' : null;
  const count = timed ? formatDuration(s.hold?.goodMs ?? 0) : String(s.totalReps);
  const unit = timed ? `${EXERCISES[ex].label.toLowerCase()} in good form` : EXERCISES[ex].unit;
  const sub = timed
    ? `${Math.round((s.hold?.formPct ?? 0) * 100)}% of the hold in good form`
    : s.counted
      ? `${s.cleanReps} clean`
      : `${s.cleanReps} clean · ${s.totalReps - s.cleanReps} flagged`;
  const a11y = `${count} ${unit}, ${date}. ${proof.verified ? 'Verified set. ' : ''}${proof.facts.map((f) => f.text).join('. ')}.`;

  return (
    <View style={[styles.card, { backgroundColor: c.ground, borderColor: c.line }]} accessible accessibilityLabel={a11y}>
      <View style={styles.cardTop}>
        <Display size={type.micro + 4} style={{ fontFamily: font.wide, letterSpacing: 1 }}>
          TRUELINE
        </Display>
        <Mono tone="muted" size={type.small}>
          {date}
        </Mono>
      </View>

      <View style={[styles.figure, { height: figH, backgroundColor: c.surface }]}>
        {photo ? (
          <ProofPhoto photo={photo} width={width - space.lg * 2} height={figH} blurFace={blurFace} />
        ) : frame && bounds ? (
          <GhostFigure
            frame={frame}
            chain={track!.chain}
            aspect={track!.aspect}
            bounds={bounds}
            size={{ w: width - space.lg * 2, h: figH }}
            color={c.chalk}
            strokeWidth={4}
          />
        ) : (
          <ExerciseGlyph exercise={ex} size={Math.round(figH * 0.9)} />
        )}
      </View>

      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <Display size={type.hero * 1.2} style={{ fontFamily: font.displayBlack }} maxFontSizeMultiplier={1}>
            {count}
          </Display>
          <Body tone="chalk2" style={{ marginBottom: 10, flexShrink: 1 }} maxFontSizeMultiplier={1}>
            {unit}
          </Body>
        </View>
        <Mono tone="muted" size={type.small} maxFontSizeMultiplier={1}>
          {`${sub}${level ? ` · ${level}` : ''} · ${formatDuration(s.activeMs)}`}
        </Mono>
        {!timed && !s.counted && s.reps.length > 0 && (
          <View style={{ marginTop: space.sm }}>
            <Tally reps={s.reps.map((r) => r.clean)} height={18} maxGroups={12} />
          </View>
        )}
      </View>

      <View style={[styles.facts, { borderTopColor: c.line }]}>
        {proof.facts.map((f) => (
          <Fact key={f.text} fact={f} />
        ))}
      </View>

      <View style={styles.cardFoot}>
        <View style={[styles.stamp, proof.verified ? { backgroundColor: c.vial } : { borderColor: c.line, borderWidth: 1 }]}>
          <Mono size={type.small} style={{ color: proof.verified ? c.vialInk : c.chalk2 }} maxFontSizeMultiplier={1}>
            {proof.verified ? 'Verified set' : 'Camera-counted set'}
          </Mono>
        </View>
        <Mono tone="muted" size={type.small} style={{ flexShrink: 1, textAlign: 'right' }} maxFontSizeMultiplier={1}>
          {photo ? 'Photo from the set' : 'No video: body points only'}
        </Mono>
      </View>
    </View>
  );
}

/** A check for what held, a plain dash for a caveat: the words say which, the mark only repeats it. */
function Fact({ fact }: { fact: ProofFact }) {
  const c = usePalette();
  return (
    <View style={styles.fact}>
      <Svg width={14} height={14} viewBox="0 0 14 14">
        {fact.ok ? (
          <Path d="M2 7.5 L5.5 11 L12 3.5" stroke={c.good} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <Path d="M3 7 H11" stroke={c.cue} strokeWidth={2} strokeLinecap="round" />
        )}
      </Svg>
      <Body size={type.caption} tone={fact.ok ? 'chalk' : 'chalk2'} style={{ flex: 1 }} maxFontSizeMultiplier={1}>
        {fact.text}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardWrap: { alignSelf: 'center', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.ground },
  card: { padding: space.lg, gap: space.lg, borderRadius: radius.lg, borderWidth: 1 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  figure: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  facts: { gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  choice: { flexDirection: 'row', gap: space.sm },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
  stamp: { paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill },
});
