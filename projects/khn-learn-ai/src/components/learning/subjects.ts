import type { SubjectId } from '@shared/contracts';

import type { IconName } from '@/components/ui';
import { STARTER_SUBJECTS } from '@/content/starter';
import type { ToneKey } from '@/theme/themes';

/** Icon and colour of each subject (fixed list, identical to the database seed). */
export const SUBJECT_META = Object.fromEntries(
  STARTER_SUBJECTS.map((s) => [s.id, { icon: s.icon as IconName, tone: s.tone as ToneKey }]),
) as Record<SubjectId, { icon: IconName; tone: ToneKey }>;

export function subjectMeta(id: string): { icon: IconName; tone: ToneKey } {
  return SUBJECT_META[id as SubjectId] ?? { icon: 'book-outline', tone: 'slate' };
}
