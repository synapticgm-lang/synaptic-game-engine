/** Combat, exit, and physical deeds do not tick on a look, a panel read, or an ask. */
export function questStepNeedsDeed(description: string): boolean {
  return /\b(?:defeat|kill|slay|warden|boss|exit|register|switch|swap|goblet|distract)\b/i.test(description ?? '');
}
