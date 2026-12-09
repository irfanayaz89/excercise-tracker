import { requireOptionalNativeModule } from 'expo';

/**
 * Keeps Trueline's own files out of backups. iPhone: a native module marks the app's
 * folders as excluded from iCloud and computer backups. Android: `allowBackup: false`
 * in app.json does the same, so there's nothing to call there.
 */
interface LocalDataNative {
  keepOffBackups(): boolean;
}

const native = requireOptionalNativeModule<LocalDataNative>('LocalData');

/** Safe to call on every launch; does nothing where the module isn't there (Android, web, tests). */
export function keepOffBackups(): void {
  try {
    native?.keepOffBackups();
  } catch {
    // Never block start-up over this: the next launch tries again.
  }
}
