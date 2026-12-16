import { ClassicWelcome } from '@/features/onboarding/ClassicWelcome';
import { LivingWelcome } from '@/features/onboarding/LivingWelcome';
import { themeName } from '@/ui/theme';

/**
 * The first-launch intro, and the plan redone from Settings (`?redo=1`). Each theme has its own:
 * Living light's dots and light, or Graphite's cards and progress bar. The questions are the same.
 */
export default function Welcome() {
  return themeName === 'living' ? <LivingWelcome /> : <ClassicWelcome />;
}
