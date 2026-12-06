import type { IconName } from '@/components/ui';
import type { BadgeId } from '@/domain/gamification';
import type { ToneKey } from '@/theme/themes';

export const BADGE_META: Record<BadgeId, { icon: IconName; tone: ToneKey }> = {
  first_lesson: { icon: 'book', tone: 'indigo' },
  first_quiz: { icon: 'help-circle', tone: 'teal' },
  perfect_quiz: { icon: 'star', tone: 'amber' },
  streak_3: { icon: 'flame', tone: 'orange' },
  streak_7: { icon: 'flame', tone: 'rose' },
  streak_30: { icon: 'bonfire', tone: 'red' },
  xp_1000: { icon: 'trophy', tone: 'amber' },
  flashcards_50: { icon: 'layers', tone: 'violet' },
  course_completed: { icon: 'school', tone: 'green' },
  explorer: { icon: 'compass', tone: 'blue' },
};
