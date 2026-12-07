/// <reference types="jest" />
/** The exercise a blocked app's price is stated in. */
import { DEFAULT_SETTINGS } from '@/storage/settings';
import { payExercise } from '../price';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: () => {}, removeItemSync: () => {} },
}));
jest.mock('@/storage/history', () => ({ listSessions: () => [], getSession: () => null }));

const on = { ...DEFAULT_SETTINGS.backflip, enabled: true, confirmedAt: 1 };

describe('the price’s exercise', () => {
  it('is the one picked on Home', () => {
    expect(payExercise({ exercise: 'plank', backflip: DEFAULT_SETTINGS.backflip })).toBe('plank');
    expect(payExercise({ exercise: 'pullup', backflip: DEFAULT_SETTINGS.backflip })).toBe('pullup');
  });

  it('never backflips, even turned on and picked: push-ups instead', () => {
    expect(payExercise({ exercise: 'backflip', backflip: on })).toBe('pushup');
    expect(payExercise({ exercise: 'backflip', backflip: DEFAULT_SETTINGS.backflip })).toBe('pushup');
  });
});
