/// <reference types="jest" />
/** Theme switching: only restart the app when the new choice looks different from what's on screen. */
import { themeChanges } from '../themeChoice';

describe('theme choice', () => {
  test('a fixed theme restarts only when it differs from the current one', () => {
    expect(themeChanges('dark', 'light', 'light')).toBe(true);
    expect(themeChanges('light', 'light', 'dark')).toBe(false);
  });

  test('"Match phone" follows the phone', () => {
    expect(themeChanges('system', 'light', 'dark')).toBe(true);
    expect(themeChanges('system', 'dark', 'dark')).toBe(false);
  });
});
