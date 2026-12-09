import { CameraView, useCameraPermissions } from 'expo-camera';
import { BackPill, useBottomPad, useTopPad } from '@/ui/StepChrome';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { scanKey } from '@/screentime/store';
import { Body, Button, Display } from '@/ui/primitives';
import { still as color, radius, space, type } from '@/ui/theme';
import { Atmosphere } from '@/ui/palette';
import { haptic } from '@/ui/haptics';

/** Scan the QR key to end a key lock (or any running focus). */
function ScanKeyScreenBody() {
  const bottomPad = useBottomPad();
  const topPad = useTopPad();
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState<string | null>(null);
  const done = useRef(false);
  // The scanner reports the same code many times a second: buzz once per new answer, not per frame.
  const lastMiss = useRef<string | null>(null);

  const onScan = (data: string) => {
    if (done.current) return;
    const res = scanKey(data);
    if (res === 'ended') {
      done.current = true;
      haptic.success();
      setMessage('Unlocked.');
      setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/screen-time')), 600);
    } else {
      if (lastMiss.current !== res) haptic.error();
      lastMiss.current = res;
      setMessage(res === 'wrong-key' ? 'That isn’t this phone’s key.' : 'Nothing is locked right now.');
    }
  };

  return (
    <View style={[styles.page, { paddingTop: topPad, paddingBottom: bottomPad }]}>
      <View style={styles.header}>
        <Display size={type.displayM}>Scan my key</Display>
        <BackPill label="Cancel" onPress={() => router.back()} />
      </View>
      {!permission ? null : permission.granted ? (
        <View style={styles.frame}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={(r) => onScan(r.data)}
          />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          <Body tone="muted">Trueline needs the camera to read your key.</Body>
          <Button
            label={permission.canAskAgain ? 'Allow the camera' : 'Open Settings'}
            onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
          />
        </View>
      )}
      <Body size={type.detail} tone={message === 'Unlocked.' ? 'good' : 'chalk'} accessibilityLiveRegion="polite">
        {message ?? 'Point the camera at your key.'}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground, paddingHorizontal: space.xl, gap: space.xl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: space.xs,
    alignItems: 'center',
    gap: space.md,
  },
  frame: { width: '100%', aspectRatio: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.raised },
});

/** Screen time lives in the Still atmosphere: a night ground and quiet type, whatever the phone's theme. */
export default function ScanKeyScreen() {
  return (
    <Atmosphere palette={color}>
      <ScanKeyScreenBody />
    </Atmosphere>
  );
}
