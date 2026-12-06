import type { Course } from '@shared/contracts';

import anglais from './anglais-present.ts';
import francais from './francais-participe.ts';
import histoire from './histoire-revolution.ts';
import fractions from './maths-fractions.ts';
import pythagore from './maths-pythagore.ts';
import methodo from './methodo-apprendre.ts';
import email from './pro-email.ts';
import python from './python-bases.ts';
import photosynthese from './sciences-photosynthese.ts';

/** Bump when starter content changes: the app re-imports bundled courses. */
export const STARTER_CONTENT_VERSION = 1;

export const STARTER_SUBJECTS = [
  { id: 'maths', position: 1, icon: 'calculator-outline', tone: 'indigo', nameFr: 'Mathématiques', nameEn: 'Mathematics' },
  { id: 'francais', position: 2, icon: 'book-outline', tone: 'rose', nameFr: 'Français', nameEn: 'French' },
  { id: 'langues', position: 3, icon: 'language-outline', tone: 'teal', nameFr: 'Langues', nameEn: 'Languages' },
  { id: 'sciences', position: 4, icon: 'flask-outline', tone: 'green', nameFr: 'Sciences', nameEn: 'Science' },
  { id: 'histoire-geo', position: 5, icon: 'earth-outline', tone: 'amber', nameFr: 'Histoire-Géo', nameEn: 'History & Geography' },
  { id: 'programmation', position: 6, icon: 'code-slash-outline', tone: 'violet', nameFr: 'Programmation', nameEn: 'Programming' },
  { id: 'methodologie', position: 7, icon: 'bulb-outline', tone: 'orange', nameFr: 'Méthodologie', nameEn: 'Study skills' },
  { id: 'professionnel', position: 8, icon: 'briefcase-outline', tone: 'blue', nameFr: 'Compétences pro', nameEn: 'Professional skills' },
] as const;

export const STARTER_COURSES: Course[] = [fractions, pythagore, francais, photosynthese, anglais, python, methodo, histoire, email];
