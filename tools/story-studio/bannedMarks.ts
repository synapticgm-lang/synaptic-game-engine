/**
 * Trademark scan for authored story text.
 * The banned strings are assembled here so studio copy never prints them.
 */

const LONG_MARK = ['Dungeons', ' & ', 'Dragons'].join('');
const SHORT_MARK = ['D', '&', 'D'].join('');

export const BANNED_MARK_LABEL = 'banned tabletop trademark';

export function findBannedMarks(text: string): string[] {
  if (!text) return [];
  const hits: string[] = [];
  if (text.includes(LONG_MARK)) hits.push(BANNED_MARK_LABEL);
  const short = new RegExp(`\\b${SHORT_MARK.replace('&', '\\&')}\\b`);
  if (short.test(text)) hits.push(BANNED_MARK_LABEL);
  return hits;
}

export function textHasBannedMark(text: string): boolean {
  return findBannedMarks(text).length > 0;
}

/** Test helper: build a fixture string without putting the mark in studio UI copy. */
export function bannedLongMarkFixture(): string {
  return LONG_MARK;
}

export function bannedShortMarkFixture(): string {
  return SHORT_MARK;
}
