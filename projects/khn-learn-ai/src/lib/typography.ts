const NBSP = ' ';

/**
 * A plain space before ; : ! ? » becomes a no-break space when the mark ends a group
 * (followed by a space, the end of the text, a closing mark or more punctuation), so
 * operators such as != and Markdown table rules (:---) are left alone.
 */
const SPACE_BEFORE = / ([:;!?»])(?=$|[\s)\]*_"'’.,…»!?])/g;
const SPACE_AFTER = /« /g;

/**
 * French typography: the space before a high punctuation mark (and inside « »)
 * must not break, otherwise a line can start with « : » or « ? ». Text without
 * such spaces (English, code) is returned unchanged, so it is safe on any content.
 */
export function frenchSpacing(text: string): string {
  if (!text.includes(' ')) return text;
  return text.replace(SPACE_BEFORE, `${NBSP}$1`).replace(SPACE_AFTER, `«${NBSP}`);
}
