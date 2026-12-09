/**
 * Android rebuilds the app's screen when the system text size or display size
 * changes, unless the activity says it handles those changes itself. A rebuild
 * drops whatever was on screen, including a set in progress. React Native
 * already re-lays out text and sizes on a configuration change, so we tell
 * Android to keep the activity and let React Native redraw.
 *
 * Expo's template already lists orientation, screen size and uiMode (light or
 * dark); this adds font scale and density.
 */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const EXTRA = ['fontScale', 'density'];

module.exports = function withConfigChanges(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const current = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
    activity.$['android:configChanges'] = [...new Set([...current, ...EXTRA])].join('|');
    return cfg;
  });
};
