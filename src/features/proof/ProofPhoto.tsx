import { Image, StyleSheet, View } from 'react-native';
import { photoLayout } from './photoLayout';
import type { ProofPhoto as Photo } from './photoStore';

/** How strongly the face is blurred: past recognising, still clearly a head. */
const FACE_BLUR = 28;
/** No head found to blur: the whole photo is blurred this much instead, never left sharp. */
const ALL_BLUR = 18;

/**
 * The set's photo in the proof card's frame, zoomed to the body. With `blurFace`, a blurred copy
 * of the photo fills a circle over the face (plain views, so the card's snapshot includes it). If
 * the head wasn't found, the whole photo is blurred rather than risk a face showing.
 */
export function ProofPhoto({ photo, width, height, blurFace }: { photo: Photo; width: number; height: number; blurFace: boolean }) {
  const { img, head } = photoLayout(photo.meta, width, height);
  const source = { uri: photo.uri };
  const wholeBlur = blurFace && !head;
  return (
    <View style={{ width, height, overflow: 'hidden' }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Image source={source} blurRadius={wholeBlur ? ALL_BLUR : 0} style={[styles.abs, img]} resizeMode="stretch" />
      {blurFace && head && (
        <View
          style={[
            styles.abs,
            {
              left: head.x - head.r,
              top: head.y - head.r,
              width: head.r * 2,
              height: head.r * 2,
              borderRadius: head.r,
              overflow: 'hidden',
            },
          ]}
        >
          <Image
            source={source}
            blurRadius={FACE_BLUR}
            resizeMode="stretch"
            style={[
              styles.abs,
              { left: img.left - (head.x - head.r), top: img.top - (head.y - head.r), width: img.width, height: img.height },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute' } });
